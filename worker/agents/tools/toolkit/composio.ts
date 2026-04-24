import { env } from 'cloudflare:workers';
import { ComposioService } from '../../../services/composio';
import { ComposioTool } from '../../../services/composio/types';
import { ErrorResult, ToolDefinition } from '../types';

type ComposioAction = 'search' | 'execute' | 'describe';

type ComposioToolArgs = {
	action: ComposioAction;
	query?: string;
	toolkit?: string;
	slug?: string;
	user_id?: string;
	connected_account_id?: string;
	arguments?: Record<string, unknown>;
	limit?: number;
};

type ComposioSearchItem = {
	slug: string;
	name?: string;
	description?: string;
	toolkit?: string;
};

type ComposioToolResult =
	| { action: 'search'; tools: ComposioSearchItem[] }
	| { action: 'describe'; tool: ComposioTool }
	| {
			action: 'execute';
			successful: boolean;
			data?: Record<string, unknown>;
			error?: string | null;
			log_id?: string;
	  }
	| ErrorResult;

const buildClient = (): ComposioService | null => {
	const apiKey = env.COMPOSIO_API_KEY;
	if (!apiKey) {
		return null;
	}
	return new ComposioService({ apiKey });
};

const toSearchItem = (tool: ComposioTool): ComposioSearchItem => ({
	slug: tool.slug,
	name: tool.name,
	description: tool.description,
	toolkit: tool.toolkit?.slug,
});

const composioToolImplementation = async (
	args: ComposioToolArgs,
): Promise<ComposioToolResult> => {
	const client = buildClient();
	if (!client) {
		return {
			error:
				'Composio is not configured. Set COMPOSIO_API_KEY in the Worker environment to enable Composio tools.',
		};
	}

	try {
		switch (args.action) {
			case 'search': {
				const response = await client.listTools({
					search: args.query,
					toolkitSlug: args.toolkit,
					limit: args.limit ?? 10,
				});
				return {
					action: 'search',
					tools: (response.items ?? []).map(toSearchItem),
				};
			}
			case 'describe': {
				if (!args.slug) {
					return { error: "'slug' is required for action 'describe'" };
				}
				const tool = await client.getTool(args.slug);
				return { action: 'describe', tool };
			}
			case 'execute': {
				if (!args.slug) {
					return { error: "'slug' is required for action 'execute'" };
				}
				if (!args.user_id) {
					return {
						error: "'user_id' is required for action 'execute' (Composio tools are user-scoped)",
					};
				}
				const response = await client.executeTool({
					slug: args.slug,
					userId: args.user_id,
					arguments: args.arguments ?? {},
					connectedAccountId: args.connected_account_id,
				});
				return {
					action: 'execute',
					successful: response.successful,
					data: response.data,
					error: response.error ?? null,
					log_id: response.log_id,
				};
			}
			default: {
				const exhaustive: never = args.action;
				return { error: `Unknown Composio action: ${String(exhaustive)}` };
			}
		}
	} catch (error) {
		return {
			error:
				error instanceof Error
					? `Composio request failed: ${error.message}`
					: 'Composio request failed with unknown error',
		};
	}
};

export const toolComposioDefinition: ToolDefinition<
	ComposioToolArgs,
	ComposioToolResult
> = {
	type: 'function' as const,
	function: {
		name: 'composio',
		description:
			'Access third-party integrations via Composio. Use action="search" to discover available tools by keyword or toolkit (e.g. github, gmail, slack, linear), action="describe" to inspect a tool\'s input schema before calling it, and action="execute" to run a tool. Tool executions are scoped to a Composio user_id, which must already have a connected account configured for the target toolkit.',
		parameters: {
			type: 'object',
			additionalProperties: false,
			properties: {
				action: {
					type: 'string',
					enum: ['search', 'describe', 'execute'],
					description:
						'search: list/filter tools; describe: fetch a single tool schema; execute: run a tool with arguments',
				},
				query: {
					type: 'string',
					description: 'Free-text search query (action=search only)',
				},
				toolkit: {
					type: 'string',
					description:
						"Filter by toolkit slug such as 'github', 'gmail', 'slack' (action=search only)",
				},
				slug: {
					type: 'string',
					description:
						"Composio tool slug, e.g. 'GITHUB_CREATE_ISSUE' (required for describe/execute)",
				},
				user_id: {
					type: 'string',
					description:
						'Composio user id to execute the tool as; must have the required connected account (required for execute)',
				},
				connected_account_id: {
					type: 'string',
					description:
						'Optional explicit connected account id to use instead of the user default',
				},
				arguments: {
					type: 'object',
					description:
						"Tool-specific arguments matching the tool's input schema (use action=describe first to inspect)",
					additionalProperties: true,
				},
				limit: {
					type: 'number',
					description: 'Max results for search (default 10)',
				},
			},
			required: ['action'],
		},
	},
	implementation: composioToolImplementation,
};
