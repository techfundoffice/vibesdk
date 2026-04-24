/**
 * Composio service types
 *
 * Shapes mirror the Composio v3 REST API (backend.composio.dev/api/v3). Only
 * the fields we actually consume are modelled so we stay resilient to
 * unrelated API changes.
 */

export interface ComposioToolParameterSchema {
	type?: string;
	properties?: Record<string, unknown>;
	required?: string[];
	[key: string]: unknown;
}

export interface ComposioTool {
	slug: string;
	name?: string;
	description?: string;
	toolkit?: {
		slug?: string;
		name?: string;
	};
	input_parameters?: ComposioToolParameterSchema;
	output_parameters?: ComposioToolParameterSchema;
	tags?: string[];
	version?: string;
}

export interface ComposioListToolsParams {
	toolSlugs?: string[];
	toolkitSlug?: string;
	search?: string;
	tags?: string[];
	limit?: number;
	important?: boolean;
}

export interface ComposioListToolsResponse {
	items: ComposioTool[];
	total_items?: number;
	next_cursor?: string | null;
}

export interface ComposioExecuteParams {
	slug: string;
	userId: string;
	arguments: Record<string, unknown>;
	connectedAccountId?: string;
	version?: string;
}

export interface ComposioExecuteResponse {
	successful: boolean;
	data?: Record<string, unknown>;
	error?: string | null;
	log_id?: string;
	session_info?: Record<string, unknown>;
}

export class ComposioServiceError extends Error {
	constructor(
		message: string,
		public readonly status?: number,
		public readonly body?: string,
	) {
		super(message);
		this.name = 'ComposioServiceError';
	}
}
