import OpenAI from 'openai';
import type {
  ILLMClient,
  LLMRequestConfig,
  LLMResponse,
  StreamChunk,
} from './ILLMClient';

/**
 * Custom error class for Qwen-specific errors
 */
export class QwenError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
    public readonly statusCode?: number,
    public readonly isRetryable: boolean = false
  ) {
    super(message);
    this.name = 'QwenError';
  }
}

/**
 * Parse Qwen API errors and return a user-friendly error with context
 */
function parseQwenError(error: unknown): QwenError {
  if (error instanceof OpenAI.APIError) {
    const statusCode = error.status;

    switch (statusCode) {
      case 401:
        return new QwenError(
          'Invalid API key. Please check your Qwen/DashScope API key configuration.',
          'INVALID_API_KEY',
          401,
          false
        );
      case 403:
        return new QwenError(
          'Access denied. Your API key may not have permission for this operation.',
          'ACCESS_DENIED',
          403,
          false
        );
      case 429:
        return new QwenError(
          'Rate limit exceeded. Please wait before making more requests.',
          'RATE_LIMIT',
          429,
          true
        );
      case 500:
      case 502:
      case 503:
        return new QwenError(
          'Qwen service is temporarily unavailable. Please try again later.',
          'SERVICE_UNAVAILABLE',
          statusCode,
          true
        );
      case 504:
        return new QwenError(
          'Request timed out. The server took too long to respond.',
          'TIMEOUT',
          504,
          true
        );
      default:
        return new QwenError(
          `Qwen API error: ${error.message}`,
          'API_ERROR',
          statusCode,
          statusCode >= 500
        );
    }
  }

  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return new QwenError('Request was cancelled.', 'ABORTED', undefined, false);
    }
    if (error.message.includes('network') || error.message.includes('ECONNREFUSED')) {
      return new QwenError(
        'Network error. Please check your internet connection.',
        'NETWORK_ERROR',
        undefined,
        true
      );
    }
    return new QwenError(`Unexpected error: ${error.message}`, 'UNKNOWN', undefined, false);
  }

  return new QwenError('An unknown error occurred.', 'UNKNOWN', undefined, false);
}

/**
 * Qwen LLM Client using OpenAI-compatible API
 * Supports DashScope API (Alibaba Cloud) or compatible endpoints
 */
export class QwenClient implements ILLMClient {
  readonly provider = 'qwen' as const;
  private client: OpenAI | null = null;
  private abortController: AbortController | null = null;

  constructor(apiKey?: string, baseURL?: string) {
    const key = apiKey ?? process.env['QWEN_API_KEY'] ?? process.env['DASHSCOPE_API_KEY'];
    const url =
      baseURL ??
      process.env['QWEN_BASE_URL'] ??
      'https://dashscope.aliyuncs.com/compatible-mode/v1';

    if (key) {
      this.client = new OpenAI({
        apiKey: key,
        baseURL: url,
      });
    }
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  async complete(config: LLMRequestConfig): Promise<LLMResponse> {
    if (!this.client) {
      throw new QwenError(
        'Qwen client not configured. Please provide a QWEN_API_KEY or DASHSCOPE_API_KEY.',
        'NOT_CONFIGURED',
        undefined,
        false
      );
    }

    this.abortController = new AbortController();

    try {
      // Build the request with tool support
      const requestBody: OpenAI.Chat.ChatCompletionCreateParamsNonStreaming = {
        model: config.model || 'qwen-plus',
        messages: config.messages.map((msg) => {
          if (msg.role === 'tool') {
            return {
              role: 'tool' as const,
              content: msg.content ?? '',
              tool_call_id: msg.tool_call_id ?? '',
            };
          }
          if (msg.role === 'assistant' && msg.tool_calls) {
            return {
              role: 'assistant' as const,
              content: msg.content,
              tool_calls: msg.tool_calls,
            };
          }
          return {
            role: msg.role as 'system' | 'user' | 'assistant',
            content: msg.content ?? '',
          };
        }),
        ...(config.maxTokens !== undefined && { max_tokens: config.maxTokens }),
        ...(config.temperature !== undefined && { temperature: config.temperature }),
      };

      // Add tools if provided
      if (config.tools && config.tools.length > 0) {
        requestBody.tools = config.tools;
        if (config.tool_choice) {
          requestBody.tool_choice = config.tool_choice;
        }
      }

      const response = await this.client.chat.completions.create(requestBody, {
        signal: this.abortController.signal,
      });

      const choice = response.choices[0];
      if (!choice) {
        throw new QwenError(
          'No response received from Qwen. The model returned an empty response.',
          'EMPTY_RESPONSE',
          undefined,
          true
        );
      }

      // Build response object, only including optional properties if they have values
      const toolCalls =
        choice.message.tool_calls && choice.message.tool_calls.length > 0
          ? choice.message.tool_calls.map((tc) => ({
              id: tc.id,
              type: 'function' as const,
              function: {
                name: tc.function.name,
                arguments: tc.function.arguments,
              },
            }))
          : undefined;

      const usage = response.usage
        ? {
            promptTokens: response.usage.prompt_tokens,
            completionTokens: response.usage.completion_tokens,
            totalTokens: response.usage.total_tokens,
          }
        : undefined;

      const finishReason = choice.finish_reason as LLMResponse['finish_reason'];

      const result: LLMResponse = {
        content: choice.message.content ?? '',
        model: response.model,
        ...(finishReason && { finish_reason: finishReason }),
        ...(toolCalls && { tool_calls: toolCalls }),
        ...(usage && { usage }),
      };

      return result;
    } catch (error) {
      if (error instanceof QwenError) {
        throw error;
      }
      throw parseQwenError(error);
    }
  }

  async *stream(config: LLMRequestConfig): AsyncGenerator<StreamChunk> {
    if (!this.client) {
      throw new QwenError(
        'Qwen client not configured. Please provide a QWEN_API_KEY or DASHSCOPE_API_KEY.',
        'NOT_CONFIGURED',
        undefined,
        false
      );
    }

    this.abortController = new AbortController();

    // Build the request with tool support
    const requestBody: OpenAI.Chat.ChatCompletionCreateParamsStreaming = {
      model: config.model || 'qwen-plus',
      messages: config.messages.map((msg) => {
        if (msg.role === 'tool') {
          return {
            role: 'tool' as const,
            content: msg.content ?? '',
            tool_call_id: msg.tool_call_id ?? '',
          };
        }
        if (msg.role === 'assistant' && msg.tool_calls) {
          return {
            role: 'assistant' as const,
            content: msg.content,
            tool_calls: msg.tool_calls,
          };
        }
        return {
          role: msg.role as 'system' | 'user' | 'assistant',
          content: msg.content ?? '',
        };
      }),
      ...(config.maxTokens !== undefined && { max_tokens: config.maxTokens }),
      ...(config.temperature !== undefined && { temperature: config.temperature }),
      stream: true,
    };

    // Add tools if provided
    if (config.tools && config.tools.length > 0) {
      requestBody.tools = config.tools;
      if (config.tool_choice) {
        requestBody.tool_choice = config.tool_choice;
      }
    }

    let stream: AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>;
    try {
      stream = await this.client.chat.completions.create(requestBody, {
        signal: this.abortController.signal,
      });
    } catch (error) {
      throw parseQwenError(error);
    }

    // Accumulate tool calls across chunks
    const toolCallsAccumulator: Map<
      number,
      { id: string; type: 'function'; function: { name: string; arguments: string } }
    > = new Map();

    try {
      for await (const chunk of stream) {
        const choice = chunk.choices[0];
        const content = choice?.delta.content ?? '';
        const finishReason = choice?.finish_reason;
        const done = finishReason !== null && finishReason !== undefined;

        // Handle tool calls in stream
        if (choice?.delta.tool_calls) {
          for (const tc of choice.delta.tool_calls) {
            const existing = toolCallsAccumulator.get(tc.index);
            if (existing) {
              // Append to existing tool call
              if (tc.function?.arguments) {
                existing.function.arguments += tc.function.arguments;
              }
            } else {
              // Create new tool call entry
              toolCallsAccumulator.set(tc.index, {
                id: tc.id ?? '',
                type: 'function',
                function: {
                  name: tc.function?.name ?? '',
                  arguments: tc.function?.arguments ?? '',
                },
              });
            }
          }
        }

        // Build tool calls array from accumulator if done
        const toolCalls =
          done && toolCallsAccumulator.size > 0
            ? Array.from(toolCallsAccumulator.values())
            : undefined;

        const streamFinishReason = finishReason as StreamChunk['finish_reason'];

        yield {
          content,
          done,
          model: chunk.model,
          ...(toolCalls && { tool_calls: toolCalls }),
          ...(streamFinishReason && { finish_reason: streamFinishReason }),
        };

        if (done) break;
      }
    } catch (error) {
      if (error instanceof QwenError) {
        throw error;
      }
      throw parseQwenError(error);
    }
  }

  abort(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }
}
