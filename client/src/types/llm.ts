export type LLMProvider = 'openai' | 'anthropic' | 'ollama' | 'qwen';

/**
 * Tool/Function calling types
 */
export interface ToolParameter {
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  description?: string;
  enum?: string[];
  items?: ToolParameter;
  properties?: Record<string, ToolParameter>;
  required?: string[];
}

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, ToolParameter>;
      required?: string[];
    };
  };
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export interface LLMConfig {
  id: string;
  userId?: string;
  provider: LLMProvider;
  model: string;
  isDefault: boolean;
}

export interface LLMRequestConfig {
  provider: LLMProvider;
  model: string;
  messages: LLMMessage[];
  maxTokens?: number;
  temperature?: number;
  stream?: boolean;
  tools?: ToolDefinition[];
  tool_choice?: 'auto' | 'none' | { type: 'function'; function: { name: string } };
}

export interface StreamChunk {
  content: string;
  done: boolean;
  model?: string;
  tool_calls?: ToolCall[];
  finish_reason?: 'stop' | 'tool_calls' | 'length' | 'content_filter';
}

export interface LLMResponse {
  content: string;
  model: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  tool_calls?: ToolCall[];
  finish_reason?: 'stop' | 'tool_calls' | 'length' | 'content_filter';
}
