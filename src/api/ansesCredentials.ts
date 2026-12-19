import adminAxios from "utils/adminAxios";

export interface AnsesCredential {
	_id: string;
	userId: string;
	userName: string;
	userEmail: string;
	folderId: string | null;
	folderName: string | null;
	etiqueta: string;
	cuilMasked: string;
	enabled: boolean;
	seguimientoAuto: boolean;
	frecuenciaDias: 7 | 15;
	syncStatus: "idle" | "syncing" | "completed" | "error";
	statusReason: "ok" | "clave_rechazada" | "segundo_factor" | "bloqueo_antibot" | "sin_sitekey" | "portal" | "desconocido" | null;
	altaCompletaEl: string | null;
	reconsultaPedidaEl: string | null;
	lastSync: string | null;
	lastSyncAttempt: string | null;
	lastError: { message: string; code: string; timestamp: string } | null;
	fallosSeguidos: number;
	consentimientoEl: string | null;
	proxima: { tipo?: "alta" | "reconsulta" | "seguimiento"; cuando?: string; motivo?: string };
	resumen: {
		leidoEl: string | null;
		expedientesEnCurso: number;
		expedientesCerrados: number;
		archivos: number;
		periodosHistoriaLaboral: number;
		prestaciones: number;
		novedadesSinAvisar: number;
	} | null;
	createdAt: string;
}

export interface AnsesFolderOption {
	_id: string;
	folderName: string;
	archived: boolean;
	tieneCredencial: boolean;
}

export interface CreateAnsesCredentialPayload {
	userEmail: string;
	folderId: string;
	cuil: string;
	clave: string;
	etiqueta?: string;
	frecuenciaDias: 7 | 15;
	consentimiento: boolean;
}

// Configuración del worker (colección anses-workers-config). El worker la lee en cada lectura.
export interface AnsesAvisosConfig {
	enabled: boolean;
	novedades: boolean;
	primeraLectura: boolean;
	claveRechazada: boolean;
	frontBaseUrl: string;
}

/** Texto de la oferta del Pack Previsional (tarjetas de /plans y de la suscripción). Colección `addoncontenidos` del hub. */
export interface PackContenido {
	subtitulo: string;
	descripcion: string;
	incluye: string[];
	editado: boolean;
	updatedAt: string | null;
	updatedBy: string | null;
	porDefecto: { subtitulo: string; descripcion: string; incluye: string[] } | null;
	limites: { subtitulo: number; descripcion: number; renglon: number; renglones: number };
}

export interface PackContenidoResponse {
	success: boolean;
	message?: string;
	data: PackContenido;
}

export interface AnsesPackConfig {
	// El worker no ingresa a Mi ANSES con claves de cuentas sin el Pack Previsional.
	exigir: boolean;
	// Cupos por bloque: claves de Mi ANSES, casos distintos calculados por período (mensual desde la contratación)
	// y cálculos previsionales guardados que suma al plan. Los lee el hub (y el worker, los clientes) al minuto.
	clientesPorBloque?: number;
	casosPorBloque?: number;
	guardadosPorBloque?: number;
	// El pack se muestra y se vende en la app y en la página de planes (interruptor de integraciones del hub). null si no se pudo leer.
	venta?: boolean | null;
	// Informativo: credenciales activas de cuentas sin pack (las que dejarían de leerse). null si no se pudo calcular.
	sinPack?: { credenciales: number; cuentas: number; total: number } | null;
}

/** Uso del Pack Previsional de una cuenta (GET /pack-uso). */
export interface PackUsoCuenta {
	userId: string;
	email: string | null;
	nombre: string | null;
	activo: boolean;
	bloques: { comprados: number; otorgados: number; total: number };
	desde: string | null;
	clientes: { usados: number; maximo: number; retenidos: number };
	casos: { limite: number; usados: number; disponibles: number; desde: string; renuevaEl: string } | null;
	guardadosExtra: number;
}
export interface PackUsoResponse {
	success: boolean;
	data: { cupos: { clientesPorBloque: number; casosPorBloque: number; guardadosPorBloque: number }; cuentas: PackUsoCuenta[] };
}

export interface AnsesLecturasConfig {
	// El alta y la lectura completa pedida se leen a los pocos minutos; apagado, esperan a la pasada diaria.
	inmediatas: boolean;
}

/** Ritmo de ingresos a Mi ANSES: separación mínima y freno automático tras fallos seguidos. */
export interface AnsesRitmoConfig {
	separacionSeg: number;
	frenoFallos: number;
	frenoMinutos: number;
}

/** Salida por el proxy residencial (Bright Data). `disponible`: el hub ve las claves en su entorno (informativo). */
export interface AnsesProxyConfig {
	enabled: boolean;
	volverADirecto: boolean;
	disponible?: boolean;
}

export interface AnsesIngresosVia {
	total: number;
	ok: number;
	fallidos: number;
	ultimo: { cuando: string; resultado: string } | null;
	freno: { fallos: number; hasta: string } | null;
}

/** Ingresos de las últimas 24 h, sin datos de la persona. */
export interface AnsesIngresosResumen {
	desde: string;
	total: number;
	porVia: Record<string, AnsesIngresosVia>;
	ultimos: { cuando: string; resultado: string; via: string; tipo: string | null; duracionSeg: number | null }[];
}

export interface AnsesWorkerConfig {
	avisos: AnsesAvisosConfig;
	pack: AnsesPackConfig;
	// Opcional: un hub anterior no lo informa.
	lecturas?: AnsesLecturasConfig;
	ritmo?: AnsesRitmoConfig;
	proxy?: AnsesProxyConfig;
	ingresos?: AnsesIngresosResumen | null;
	updatedAt: string | null;
	updatedBy: string | null;
}

interface ConfigResponse {
	success: boolean;
	message?: string;
	data: AnsesWorkerConfig;
}

interface ItemResponse {
	success: boolean;
	message: string;
	data?: AnsesCredential;
}

interface ListResponse {
	success: boolean;
	data: AnsesCredential[];
	pagination: { page: number; limit: number; total: number; pages: number };
}

const BASE = "/api/anses-credentials";

const ansesCredentialsService = {
	async list(params: { page?: number; limit?: number; estado?: string } = {}): Promise<ListResponse> {
		return (await adminAxios.get(BASE, { params })).data;
	},
	async create(payload: CreateAnsesCredentialPayload): Promise<ItemResponse> {
		return (await adminAxios.post(BASE, payload)).data;
	},
	// Carpetas de la cuenta, para elegir a cuál pertenece la credencial (una carpeta admite una sola).
	async folders(userEmail: string, q?: string): Promise<{ success: boolean; data: AnsesFolderOption[] }> {
		return (await adminAxios.get(`${BASE}/folders`, { params: { userEmail, q } })).data;
	},
	async updateCarpeta(id: string, folderId: string): Promise<ItemResponse> {
		return (await adminAxios.put(`${BASE}/${id}/carpeta`, { folderId })).data;
	},
	async update(id: string, payload: { etiqueta?: string; frecuenciaDias?: 7 | 15; seguimientoAuto?: boolean }): Promise<ItemResponse> {
		return (await adminAxios.patch(`${BASE}/${id}`, payload)).data;
	},
	async toggle(id: string): Promise<ItemResponse> {
		return (await adminAxios.patch(`${BASE}/${id}/toggle`)).data;
	},
	async reconsulta(id: string): Promise<ItemResponse> {
		return (await adminAxios.post(`${BASE}/${id}/reconsulta`)).data;
	},
	async updateClave(id: string, clave: string): Promise<ItemResponse> {
		return (await adminAxios.put(`${BASE}/${id}/clave`, { clave })).data;
	},
	async getConfig(): Promise<ConfigResponse> {
		return (await adminAxios.get(`${BASE}/config`)).data;
	},
	async updateConfig(cambios: {
		avisos?: Partial<AnsesAvisosConfig>;
		pack?: { exigir: boolean; venta?: boolean };
		lecturas?: AnsesLecturasConfig;
		ritmo?: AnsesRitmoConfig;
		proxy?: { enabled: boolean; volverADirecto: boolean };
	}): Promise<ConfigResponse> {
		return (await adminAxios.put(`${BASE}/config`, cambios)).data;
	},
	async getPackUso(): Promise<PackUsoResponse> {
		return (await adminAxios.get(`${BASE}/pack-uso`)).data;
	},
	async getPackContenido(): Promise<PackContenidoResponse> {
		return (await adminAxios.get(`${BASE}/pack-contenido`)).data;
	},
	async updatePackContenido(
		cambios: Partial<Pick<PackContenido, "subtitulo" | "descripcion" | "incluye">>,
	): Promise<PackContenidoResponse> {
		return (await adminAxios.put(`${BASE}/pack-contenido`, cambios)).data;
	},
	async remove(id: string): Promise<ItemResponse> {
		return (await adminAxios.delete(`${BASE}/${id}`)).data;
	},
};

export default ansesCredentialsService;
