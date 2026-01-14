/**
 * AI Tools - Functions that can be called by LLM
 */

import type { ToolDefinition } from '../llm/ILLMClient';

/**
 * Create a new conversation branch tool definition
 */
export const createBranchTool: ToolDefinition = {
  type: 'function',
  function: {
    name: 'create_conversation_branch',
    description:
      'Create a new conversation branch from a specific message. This allows exploring alternative conversation paths. Use this when you want to try a different approach, explore a "what if" scenario, or when the user explicitly asks to branch the conversation.',
    parameters: {
      type: 'object',
      properties: {
        parent_message_id: {
          type: 'string',
          description:
            'The ID of the message to branch from. This will be the parent of the new branch.',
        },
        branch_name: {
          type: 'string',
          description:
            'A descriptive name for the new branch (e.g., "Alternative approach", "What if scenario", "Debug attempt 2"). Keep it concise but descriptive.',
        },
        initial_message: {
          type: 'string',
          description:
            'Optional initial message content for the new branch. If provided, this will be the first message in the new branch.',
        },
        reason: {
          type: 'string',
          description:
            'Brief explanation of why this branch is being created. Helps with branch management and navigation.',
        },
      },
      required: ['parent_message_id', 'branch_name'],
    },
  },
};

/**
 * List available branches tool definition
 */
export const listBranchesTool: ToolDefinition = {
  type: 'function',
  function: {
    name: 'list_branches',
    description:
      'List all conversation branches in the current conversation. Shows branch hierarchy and helps navigate between different conversation paths.',
    parameters: {
      type: 'object',
      properties: {
        conversation_id: {
          type: 'string',
          description: 'The ID of the conversation to list branches for.',
        },
        include_metadata: {
          type: 'boolean',
          description:
            'Whether to include additional metadata like creation time, message count, etc.',
        },
      },
      required: ['conversation_id'],
    },
  },
};

/**
 * Switch to a different branch tool definition
 */
export const switchBranchTool: ToolDefinition = {
  type: 'function',
  function: {
    name: 'switch_branch',
    description:
      'Switch the current conversation view to a different branch. This changes which conversation path is currently active.',
    parameters: {
      type: 'object',
      properties: {
        branch_id: {
          type: 'string',
          description: 'The ID of the branch to switch to.',
        },
        conversation_id: {
          type: 'string',
          description: 'The ID of the conversation containing the branch.',
        },
      },
      required: ['branch_id', 'conversation_id'],
    },
  },
};

/**
 * All available tools for the AI
 */
export const availableTools: ToolDefinition[] = [
  createBranchTool,
  listBranchesTool,
  switchBranchTool,
];

/**
 * Tool execution result type
 */
export interface ToolExecutionResult {
  success: boolean;
  data?: unknown;
  error?: string;
}

/**
 * Tool executor function type
 */
export type ToolExecutor = (args: Record<string, unknown>) => Promise<ToolExecutionResult>;

/**
 * Tool registry - maps tool names to their executors
 */
export const toolRegistry: Map<string, ToolExecutor> = new Map();

/**
 * Register a tool executor
 */
export function registerToolExecutor(toolName: string, executor: ToolExecutor): void {
  toolRegistry.set(toolName, executor);
}

/**
 * Execute a tool by name
 */
export async function executeTool(
  toolName: string,
  args: Record<string, unknown>
): Promise<ToolExecutionResult> {
  const executor = toolRegistry.get(toolName);
  if (!executor) {
    return {
      success: false,
      error: `Unknown tool: ${toolName}`,
    };
  }

  try {
    return await executor(args);
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
    };
  }
}
