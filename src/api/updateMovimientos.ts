// workersAxios (pjn/cache-api → rs0) y NO pjnAxios (pjn/api del hub → Atlas):
// el manager y los workers de update-movimientos leen su configuración de rs0.
// Con pjnAxios, los PUT de esta vista escribían en Atlas — el worker nunca los
// veía y el espejo local→Atlas los pisaba en el ciclo siguiente (split-brain,
// detectado 25/08/2026). Mismo patrón que etapaStats.ts / plazos.ts.
import workersAxios from "utils/workersAxios";

// ── Interfaces ────────────────────────────────────────────────────────────────

export interface UpdateMovimientosWorkerConfig {
	_id: string;
	worker_id: string;
	fuero: "CIV" | "CSS" | "CNT" | "COM";
	enabled: boolean;
	cronPattern: string;
	batchSize: number;
	lockTimeoutMinutes: number;
	/** Una causa se intenta a lo sumo una vez por esta ventana (h). 0 = sin límite. */
	updateThresholdHours?: number;
	/** true: el worker no baja update después de procesar; la causa queda en seguimiento hasta bajarla a mano. */
	mantenerUpdate?: boolean;
	errorCooldown: {
		enabled: boolean;
		maxConsecutiveErrors: number;
		cooldownHours: number;
	};
	captcha: {
		defaultProvider: "2captcha" | "capsolver" | "captchaai";
		fallbackEnabled: boolean;
		apiKeys: {
			twocaptcha: { key: string; enabled: boolean };
			capsolver: { key: string; enabled: boolean };
			captchaai: { key: string; enabled: boolean };
		};
		minimumBalance: number;
	};
	updateProgress: {
		totalEligible: number;
		processedToday: number;
		lastEligibleCalculation?: string;
		currentCycleStart?: string;
		completionPercentage: number;
	};
	stats: {
		totalProcessed: number;
		totalSuccess: number;
		totalFailed: number;
		totalNewMovimientos: number;
		lastRun?: string;
		lastSuccessfulRun?: string;
	};
	statsToday: {
		date?: string;
		processed: number;
		success: number;
		failed: number;
		newMovimientos: number;
	};
	/** Plan de update por plazos entre hitos (pjn-workers-scraping, update-plan-worker). */
	plan?: UpdatePlanConfig;
	createdAt?: string;
	updatedAt?: string;
}

export interface UpdatePlanPlazo {
	n: number;
	p50: number | null;
	p75: number | null;
	p90: number | null;
}

export interface UpdatePlanCorrida {
	at: string;
	dry: boolean;
	turno: string;
	ventanaDesde: string;
	segmentos: number;
	candidatas: number;
	vencidas: number;
	pendientesPrevias: number;
	vencidasLiberadas: number;
	cupo: number;
	marcadas: number;
	porEtapa: Record<string, { vencidas: number; antiguas?: number; cupo?: number; marcadas: number }>;
	plazos: Record<string, { por: "juzgado" | "sala"; general: UpdatePlanPlazo; grupos: Record<string, UpdatePlanPlazo> }>;
	muestra: { causa: string; etapa: string; grupo: string; transcurridos: number; umbralDias: number; p90: number }[];
	duracionMs: number;
}

export interface UpdatePlanConfig {
	enabled: boolean;
	cupoDiario: number;
	ventanaMeses: number;
	minMuestra: number;
	repetirCadaDias: number;
	vencerPendienteDias: number;
	maxAntiguedadDias?: number;
	cron?: string;
	ultimaCorrida?: UpdatePlanCorrida | null;
}

export interface UpdatePlanEstado {
	fuero: string;
	pendientes: number;
	pendientesPorEtapa: Record<string, number>;
	hechas24h: number;
	hechas7d: number;
	conNovedad7d: number;
	liberadas7d: number;
	ultimasHechas: {
		_id: string;
		causa: string;
		caratula?: string;
		juzgado?: number;
		sala?: number;
		etapaPlan?: string;
		grupo?: string;
		transcurridos?: number;
		hechoAt?: string;
		movimientosNuevos: number;
		etapaActual: string | null;
	}[];
}

export interface ManagerFueroState {
	pending: number;
	current: number;
	optimal: number;
	action: string;
}

export interface ManagerCurrentState {
	totalPending: number;
	fueros: Record<string, ManagerFueroState>;
	resources?: {
		cpuUsage: number;
		memoryUsage: number;
		freeMemoryMB: number;
	};
	timestamp?: string;
}

export interface UpdateMovimientosManagerConfig {
	_id: string;
	name: string;
	config: {
		checkInterval: number;
		maxWorkers: number;
		minWorkers: number;
		scaleThreshold: number;
		scaleDownThreshold: number;
		cpuThreshold: number;
		memoryThreshold: number;
		workStartHour: number;
		workEndHour: number;
		workDays: number[];
		fueros: string[];
	};
	currentState: ManagerCurrentState;
	updatedAt?: string;
}

// ── Service ───────────────────────────────────────────────────────────────────

const BASE = "/api/configuracion-update-movimientos";

const UpdateMovimientosService = {
	async getWorkerConfigs(): Promise<UpdateMovimientosWorkerConfig[]> {
		const res = await workersAxios.get<{ success: boolean; data: UpdateMovimientosWorkerConfig[] }>(BASE + "/");
		return res.data.data;
	},

	async updateWorkerConfig(id: string, data: Partial<UpdateMovimientosWorkerConfig>): Promise<UpdateMovimientosWorkerConfig> {
		const res = await workersAxios.put<{ success: boolean; data: UpdateMovimientosWorkerConfig }>(`${BASE}/${id}`, data);
		return res.data.data;
	},

	async getManagerConfig(): Promise<UpdateMovimientosManagerConfig> {
		const res = await workersAxios.get<{ success: boolean; data: UpdateMovimientosManagerConfig }>(BASE + "/manager");
		return res.data.data;
	},

	async getPlanEstado(fuero: string): Promise<UpdatePlanEstado> {
		const res = await workersAxios.get<{ success: boolean; data: UpdatePlanEstado }>(`${BASE}/plan/${fuero}/estado`);
		return res.data.data;
	},

	async updatePlan(id: string, plan: Partial<UpdatePlanConfig>): Promise<UpdateMovimientosWorkerConfig> {
		const res = await workersAxios.put<{ success: boolean; data: UpdateMovimientosWorkerConfig }>(`${BASE}/${id}`, { plan });
		return res.data.data;
	},

	async updateManagerConfig(config: Partial<UpdateMovimientosManagerConfig["config"]>): Promise<UpdateMovimientosManagerConfig> {
		const res = await workersAxios.put<{ success: boolean; data: UpdateMovimientosManagerConfig }>(BASE + "/manager", { config });
		return res.data.data;
	},
};

export default UpdateMovimientosService;
