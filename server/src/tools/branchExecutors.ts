/**
 * Branch tool executors - implementations for branch-related AI tools
 */

import type { ToolExecutionResult, ToolExecutor } from './index';
import { registerToolExecutor } from './index';

/**
 * Branch creation request interface
 */
interface CreateBranchArgs {
  parent_message_id: string;
  branch_name: string;
  initial_message?: string;
  reason?: string;
}

/**
 * List branches request interface
 */
interface ListBranchesArgs {
  conversation_id: string;
  include_metadata?: boolean;
}

/**
 * Switch branch request interface
 */
interface SwitchBranchArgs {
  branch_id: string;
  conversation_id: string;
}

/**
 * Branch data structure
 */
interface BranchInfo {
  id: string;
  name: string;
  parentMessageId: string;
  messageCount: number;
  createdAt: Date;
  reason?: string;
}

// In-memory store for branch metadata (TODO: move to database)
const branchStore: Map<string, BranchInfo> = new Map();

/**
 * Parse and validate CreateBranchArgs from unknown input
 */
function parseCreateBranchArgs(args: Record<string, unknown>): CreateBranchArgs | null {
  const parent_message_id = typeof args['parent_message_id'] === 'string' ? args['parent_message_id'] : undefined;
  const branch_name = typeof args['branch_name'] === 'string' ? args['branch_name'] : undefined;
  const initial_message = typeof args['initial_message'] === 'string' ? args['initial_message'] : undefined;
  const reason = typeof args['reason'] === 'string' ? args['reason'] : undefined;

  if (!parent_message_id || !branch_name) {
    return null;
  }

  return {
    parent_message_id,
    branch_name,
    ...(initial_message !== undefined && { initial_message }),
    ...(reason !== undefined && { reason }),
  };
}

/**
 * Execute branch creation
 */
export const createBranchExecutor: ToolExecutor = async (
  args: Record<string, unknown>
): Promise<ToolExecutionResult> => {
  const parsed = parseCreateBranchArgs(args);

  // Validate required parameters
  if (!parsed) {
    return {
      success: false,
      error: 'parent_message_id and branch_name are required',
    };
  }

  const { parent_message_id, branch_name, initial_message, reason } = parsed;

  try {
    // Generate a new branch ID
    const branchId = crypto.randomUUID();
    const now = new Date();

    // Create branch info
    const branchInfo: BranchInfo = {
      id: branchId,
      name: branch_name,
      parentMessageId: parent_message_id,
      messageCount: initial_message ? 1 : 0,
      createdAt: now,
      ...(reason && { reason }),
    };

    // Store branch metadata
    branchStore.set(branchId, branchInfo);

    // TODO: Call messageRouter.createBranch to persist to database
    // const result = await trpcCaller.message.createBranch({
    //   parentMessageId: parent_message_id,
    //   sourceType: 'manual',
    //   sourceReason: 'edit',
    // });

    return {
      success: true,
      data: {
        branch_id: branchId,
        branch_name,
        parent_message_id,
        created_at: now.toISOString(),
        message: `Branch "${branch_name}" created successfully from message ${parent_message_id}`,
        initial_message_added: !!initial_message,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create branch',
    };
  }
};

/**
 * Parse and validate ListBranchesArgs from unknown input
 */
function parseListBranchesArgs(args: Record<string, unknown>): ListBranchesArgs | null {
  const conversation_id = typeof args['conversation_id'] === 'string' ? args['conversation_id'] : undefined;
  const include_metadata = typeof args['include_metadata'] === 'boolean' ? args['include_metadata'] : undefined;

  if (!conversation_id) {
    return null;
  }

  return {
    conversation_id,
    ...(include_metadata !== undefined && { include_metadata }),
  };
}

/**
 * Execute list branches
 */
export const listBranchesExecutor: ToolExecutor = async (
  args: Record<string, unknown>
): Promise<ToolExecutionResult> => {
  const parsed = parseListBranchesArgs(args);

  if (!parsed) {
    return {
      success: false,
      error: 'conversation_id is required',
    };
  }

  const { conversation_id, include_metadata } = parsed;

  try {
    // TODO: Fetch from database
    // For now, return branches from in-memory store
    const branches = Array.from(branchStore.values());

    const result = branches.map((branch) => {
      if (include_metadata) {
        return {
          id: branch.id,
          name: branch.name,
          parent_message_id: branch.parentMessageId,
          message_count: branch.messageCount,
          created_at: branch.createdAt.toISOString(),
          reason: branch.reason,
        };
      }
      return {
        id: branch.id,
        name: branch.name,
        parent_message_id: branch.parentMessageId,
      };
    });

    return {
      success: true,
      data: {
        conversation_id,
        branches: result,
        total_count: result.length,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to list branches',
    };
  }
};

/**
 * Parse and validate SwitchBranchArgs from unknown input
 */
function parseSwitchBranchArgs(args: Record<string, unknown>): SwitchBranchArgs | null {
  const branch_id = typeof args['branch_id'] === 'string' ? args['branch_id'] : undefined;
  const conversation_id = typeof args['conversation_id'] === 'string' ? args['conversation_id'] : undefined;

  if (!branch_id || !conversation_id) {
    return null;
  }

  return { branch_id, conversation_id };
}

/**
 * Execute switch branch
 */
export const switchBranchExecutor: ToolExecutor = async (
  args: Record<string, unknown>
): Promise<ToolExecutionResult> => {
  const parsed = parseSwitchBranchArgs(args);

  if (!parsed) {
    return {
      success: false,
      error: 'branch_id and conversation_id are required',
    };
  }

  const { branch_id, conversation_id } = parsed;

  try {
    // Check if branch exists
    const branch = branchStore.get(branch_id);
    if (!branch) {
      return {
        success: false,
        error: `Branch "${branch_id}" not found`,
      };
    }

    // TODO: Update active branch in database/state

    return {
      success: true,
      data: {
        branch_id,
        conversation_id,
        branch_name: branch.name,
        message: `Switched to branch "${branch.name}"`,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to switch branch',
    };
  }
};

/**
 * Register all branch tool executors
 */
export function registerBranchExecutors(): void {
  registerToolExecutor('create_conversation_branch', createBranchExecutor);
  registerToolExecutor('list_branches', listBranchesExecutor);
  registerToolExecutor('switch_branch', switchBranchExecutor);
}

// Auto-register on module load
registerBranchExecutors();
