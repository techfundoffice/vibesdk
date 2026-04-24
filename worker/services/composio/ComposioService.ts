/**
 * Composio Service
 *
 * Thin fetch-based client for the Composio v3 REST API. Cloudflare Workers
 * cannot run the Node-oriented `@composio/core` SDK reliably, so this service
 * implements the subset of endpoints the platform needs:
 *   - List/search tools
 *   - Retrieve a single tool schema
 *   - Execute a tool against a user-scoped connected account
 *
 * Auth: `x-api-key` header carrying the workspace API key.
 */

import { createLogger } from '../../logger';
import {
	ComposioExecuteParams,
	ComposioExecuteResponse,
	ComposioListToolsParams,
	ComposioListToolsResponse,
	ComposioServiceError,
	ComposioTool,
} from './types';

const DEFAULT_BASE_URL = 'https://backend.composio.dev/api/v3';
const DEFAULT_TIMEOUT_MS = 30_000;

export interface ComposioServiceOptions {
	apiKey: string;
	baseUrl?: string;
	timeoutMs?: number;
}

export class ComposioService {
	private static readonly logger = createLogger('ComposioService');

	private readonly apiKey: string;
	private readonly baseUrl: string;
	private readonly timeoutMs: number;

	constructor(options: ComposioServiceOptions) {
		if (!options.apiKey) {
			throw new ComposioServiceError(
				'COMPOSIO_API_KEY is required to construct ComposioService',
			);
		}
		this.apiKey = options.apiKey;
		this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '');
		this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	}

	async listTools(
		params: ComposioListToolsParams = {},
	): Promise<ComposioListToolsResponse> {
		const query = new URLSearchParams();
		if (params.toolSlugs?.length) {
			query.set('tool_slugs', params.toolSlugs.join(','));
		}
		if (params.toolkitSlug) {
			query.set('toolkit_slug', params.toolkitSlug);
		}
		if (params.search) {
			query.set('search', params.search);
		}
		if (params.tags?.length) {
			for (const tag of params.tags) {
				query.append('tags', tag);
			}
		}
		if (typeof params.limit === 'number') {
			query.set('limit', String(params.limit));
		}
		if (typeof params.important === 'boolean') {
			query.set('important', String(params.important));
		}

		const suffix = query.toString() ? `?${query.toString()}` : '';
		return this.request<ComposioListToolsResponse>('GET', `/tools${suffix}`);
	}

	async getTool(slug: string): Promise<ComposioTool> {
		if (!slug) {
			throw new ComposioServiceError('Tool slug is required');
		}
		return this.request<ComposioTool>('GET', `/tools/${encodeURIComponent(slug)}`);
	}

	async executeTool(
		params: ComposioExecuteParams,
	): Promise<ComposioExecuteResponse> {
		if (!params.slug) {
			throw new ComposioServiceError('Tool slug is required');
		}
		if (!params.userId) {
			throw new ComposioServiceError('userId is required for tool execution');
		}

		const body: Record<string, unknown> = {
			user_id: params.userId,
			arguments: params.arguments ?? {},
		};
		if (params.connectedAccountId) {
			body.connected_account_id = params.connectedAccountId;
		}
		if (params.version) {
			body.version = params.version;
		}

		return this.request<ComposioExecuteResponse>(
			'POST',
			`/tools/${encodeURIComponent(params.slug)}/execute`,
			body,
		);
	}

	private async request<TResponse>(
		method: 'GET' | 'POST',
		path: string,
		body?: Record<string, unknown>,
	): Promise<TResponse> {
		const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
		const headers: Record<string, string> = {
			'x-api-key': this.apiKey,
			Accept: 'application/json',
			'User-Agent': 'vibesdk/1.0',
		};
		if (body !== undefined) {
			headers['Content-Type'] = 'application/json';
		}

		const response = await fetch(url, {
			method,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: AbortSignal.timeout(this.timeoutMs),
		});

		const rawBody = await response.text();
		if (!response.ok) {
			ComposioService.logger.error('Composio API error', {
				method,
				path,
				status: response.status,
				body: rawBody.slice(0, 2000),
			});
			throw new ComposioServiceError(
				`Composio API ${method} ${path} failed with ${response.status}`,
				response.status,
				rawBody,
			);
		}

		if (!rawBody) {
			return {} as TResponse;
		}

		try {
			return JSON.parse(rawBody) as TResponse;
		} catch (error) {
			throw new ComposioServiceError(
				`Failed to parse Composio response as JSON: ${
					error instanceof Error ? error.message : 'Unknown error'
				}`,
				response.status,
				rawBody,
			);
		}
	}
}
