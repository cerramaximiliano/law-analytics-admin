import adminAxios from "utils/adminAxios";

// ==================== Tipos ====================

export type PortalKey = "pjn" | "scba" | "mev";
export type PortalStatusValue = "healthy" | "degraded" | "maintenance" | "down" | "unknown";
export type IncidentKind = "mantenimiento" | "caida" | "degradado";

export interface NormalizedIncident {
	id: string;
	portal: PortalKey;
	kind: IncidentKind;
	startedAt: string | null;
	endedAt: string | null;
	durationMs: number | null;
	active: boolean;
	detectedBy: string | null;
	resolvedBy: string | null;
	message: string | null;
	extra: {
		consecutiveDetections?: number | null;
		type?: string | null;
		totalErrors?: number | null;
		attempts?: number | null;
		affectedCredentialsCount?: number | null;
		affectedWorkers?: string[];
	};
}

export interface PortalState {
	portal: PortalKey;
	status: PortalStatusValue;
	message: string | null;
	lastTransitionAt: string | null;
	lastSuccessAt: string | null;
	lastFailureAt: string | null;
	consecutiveFailures: number;
	firstFailureAt: string | null;
	activeIncident: NormalizedIncident | null;
	lastResolvedIncident: NormalizedIncident | null;
}

export interface PortalesStatusResponse {
	success: boolean;
	data: Record<PortalKey, PortalState>;
}

export interface PortalIncidentsResponse {
	success: boolean;
	data: {
		items: NormalizedIncident[];
		pagination: { page: number; limit: number; total: number; pages: number };
	};
}

export interface ImpactedUser {
	userId: string;
	credencial: string | null;
	causas: number | null;
	ultimaAntes: string;
	primeraDespues: string | null;
	credencialCaida: boolean;
	email: string;
	nombre: string;
	horasSinActualizar: number;
	pendiente: boolean;
	/** Texto para responderle a este usuario */
	texto: string;
}

export interface IncidentImpact {
	incidente: NormalizedIncident;
	/** Motivo por el que no se puede calcular (historial vencido), o null */
	sinDatos: string | null;
	aviso: string | null;
	usuarios: ImpactedUser[];
	/** Texto general del incidente, sin datos de un usuario */
	texto: string;
}

export interface IncidentFilters {
	kind?: IncidentKind | "";
	/** YYYY-MM-DD, día de Argentina */
	desde?: string;
	hasta?: string;
}

// ==================== Fetchers ====================

export async function getPortalesStatus(): Promise<PortalesStatusResponse["data"]> {
	const res = await adminAxios.get<PortalesStatusResponse>("/api/portales/status");
	return res.data.data;
}

export async function getPortalIncidents(
	portal: PortalKey,
	opts: { page?: number; limit?: number; resolved?: boolean } & IncidentFilters = {},
): Promise<PortalIncidentsResponse["data"]> {
	const params: Record<string, string | number> = {
		page: opts.page ?? 1,
		limit: opts.limit ?? 20,
	};
	if (opts.resolved !== undefined) params.resolved = String(opts.resolved);
	if (opts.kind) params.kind = opts.kind;
	if (opts.desde) params.desde = opts.desde;
	if (opts.hasta) params.hasta = opts.hasta;
	const res = await adminAxios.get<PortalIncidentsResponse>(`/api/portales/${portal}/incidents`, { params });
	return res.data.data;
}

export async function getIncidentImpact(portal: PortalKey, id: string): Promise<IncidentImpact> {
	const res = await adminAxios.get<{ success: boolean; data: IncidentImpact }>(
		`/api/portales/${portal}/incidents/${encodeURIComponent(id)}/impact`,
	);
	return res.data.data;
}
