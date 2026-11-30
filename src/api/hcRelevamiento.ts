// Relevamiento del haber de caja (pjn-liquidacion-worker/scripts/hc-relevamiento.js, cron horario en worker_02).
// Endpoints en pjn-api (/api/hc-relevamiento) servidos por pjn/cache-api contra el rs0 (VITE_WORKERS_URL).
import workersAxios from "utils/workersAxios";

export type EstadoCaso =
	| "cerrado"
	| "explicado"
	| "insumo"
	| "abierto"
	| "sentencia"
	| "docente"
	| "investigador"
	| "descartado"
	| "fuera_de_alcance"
	| "error_motor"
	| "sin_comparables"
	| "reemplazado";

export type EstadoRevision = "pendiente" | "corregida" | "validada" | "descartada";

export type MotivoRevision =
	| "fad_no_leida"
	| "fecha_invalida"
	| "fecha_corregida"
	| "importe_corregido"
	| "sin_tiempos"
	| "tiempos_inconsistentes"
	| "filas_ocr"
	| "categorias_ocr"
	| "moratoria_no_capturada"
	| "calidad_ocr";

export const MOTIVO_LABEL: Record<MotivoRevision, string> = {
	fad_no_leida: "FAD no leída",
	fecha_invalida: "Fecha imposible (fila fuera del cálculo)",
	fecha_corregida: "Año mal leído corregido",
	importe_corregido: "Importe corregido con el actualizado impreso",
	sin_tiempos: "Sin tiempos de servicio",
	tiempos_inconsistentes: "Tiempos inconsistentes o imposibles",
	filas_ocr: "Filas de remuneraciones",
	categorias_ocr: "Categoría de autónomo sin período",
	moratoria_no_capturada: "Moratoria no capturada",
	calidad_ocr: "Lectura dudosa (abierto)",
};

export const ESTADO_LABEL: Record<EstadoCaso, string> = {
	cerrado: "Cerrado",
	explicado: "Explicado",
	insumo: "Insumo",
	abierto: "Abierto",
	sentencia: "Sentencia",
	docente: "Jubilación docente",
	investigador: "Jubilación de investigador científico",
	descartado: "Descartado",
	fuera_de_alcance: "Fuera de alcance",
	error_motor: "Error del motor",
	sin_comparables: "Sin comparables",
	reemplazado: "Reemplazado",
};

export const COMPONENTES = ["sumatoria", "W", "R", "PBU", "PC", "PAP"] as const;
export type Componente = (typeof COMPONENTES)[number];

export interface ComponenteEval {
	e: number | null;
	estado: "ok" | "explicado" | "insumo" | "abierto" | "sin_dato" | "sentencia";
	nota?: string;
	regla?: string;
	valor?: unknown;
}

export interface Desvio {
	componente: string;
	regla: string;
	valor: unknown;
}

export interface RevisionEval {
	requerida: boolean;
	motivos: MotivoRevision[];
	detalle?: { filasLeidas: number | null; filasEsperadas: number | null; huecos: number; dudosas: number; difSumaDep: number | null };
	estado: EstadoRevision | null;
	actualizadoEn: string | null;
}

export interface Impresos {
	W?: number | null;
	R?: number | null;
	sumatoria?: number | null;
	sumatoriaDep?: number | null;
	PBU?: number | null;
	PC?: number | null;
	PAP?: number | null;
	periodoDep?: { desde: string | null; hasta: string | null };
}

export interface CasoListItem {
	_id: string;
	fuente: "detalleBeneficio" | "sica";
	fadMes: string | null;
	estado: EstadoCaso;
	estadoReferencia?: EstadoCaso;
	pension?: boolean;
	moratoria?: boolean;
	calidadOk?: boolean;
	causaYear?: number;
	componentes: Partial<Record<Componente, ComponenteEval>>;
	desvios: Desvio[];
	causas: string[];
	/** años imposibles del OCR: corregidos (un solo dígito, encaja con la fila o sus vecinas) o fuera del cálculo (null) */
	correccionesFecha?: { campo: string; leido: string; corregido: string | null }[];
	/** auditoría por fila contra el importe actualizado impreso (constancias) */
	filas?: FilasAuditoria;
	desviosFila?: { regla: string; valor: unknown; filas: number }[];
	revision?: RevisionEval;
	impresos?: Impresos;
	recalculos?: string[];
	/** jubilación docente (Ley 24.016): suplemento hasta el 82 % del cargo; insumo para el motor del régimen */
	docente?: DocenteEval;
	/** jubilación de investigador científico (régimen especial, 85 % del cargo en lo impreso): mismos campos que la docente */
	investigador?: DocenteEval;
	evaluadoEn?: string;
	versionHub?: string;
}

export interface DocenteEval {
	regimen?: "docente" | "investigador";
	/** concepto del suplemento o tipo de prestación ("DOC.", "INV.C.") */
	detectadoPor?: "concepto" | "prestacion";
	suplementoMensual: number | null;
	suplementoRetroactivo: number | null;
	totalHaberActividad: number | null;
	totalHaber: number | null;
	porcentajeImpreso: number | null;
	porcentaje: number | null;
	sumaHaber: number | null;
	factorTotal: number | null;
	factorMotor: number | null;
	factorPC: number | null;
	factorPAP: number | null;
	/** TOTAL impreso movido con la movilidad general (FAD, acuerdo], redondeo mes a mes */
	totalMovido?: number | null;
	controles: Record<string, boolean | null>;
}

export interface CasosParams {
	fuente?: "detalleBeneficio" | "sica" | "todas";
	estado?: string;
	revision?: "requerida" | "revisada";
	motivo?: MotivoRevision;
	regla?: string;
	componente?: Componente;
	componenteEstado?: string;
	page?: number;
	limit?: number;
}

export interface CasosResponse {
	docs: CasoListItem[];
	total: number;
	page: number;
	limit: number;
	pages: number;
}

export interface Tiempo {
	a: number;
	m: number;
	d: number;
}
export interface TiemposTramo {
	dep: Tiempo | null;
	aut: Tiempo | null;
	sim: Tiempo | null;
}
export interface Tiempos {
	antes?: TiemposTramo;
	despues?: TiemposTramo;
	total?: Tiempo | null;
}

export interface FilaPrpa {
	periodo: string;
	desde?: string;
	hasta?: string;
	meses?: number;
	moneda?: string;
	importe: number;
	actualizado?: number;
	pagina?: number;
	dudosa?: boolean;
	crudo?: string;
}

export interface CategoriaAutonomo {
	desde?: string | null;
	hasta?: string | null;
	categoria?: string | null;
	meses?: number | null;
	renta?: number | null;
	pagina?: number;
	dudosa?: boolean;
}

export interface ConceptoLiquidado {
	codigo?: string;
	concepto?: string;
	importe?: number | null;
	clave?: string;
	signo?: number;
}

export interface PrpaDetalle {
	_id: string;
	fuente: string;
	docKey?: string;
	causaId?: string;
	juzgado?: number | null;
	secretaria?: number | null;
	hojaIdx?: number;
	movOrigen?: string;
	version?: string;
	categoriasAutonomo?: CategoriaAutonomo[];
	hoja?: { paginas?: number[]; conceptos?: { mensual?: ConceptoLiquidado[]; retroactivo?: ConceptoLiquidado[] } };
	fechas?: Record<string, string | null>;
	impresos?: Impresos & Record<string, unknown>;
	tiempos?: { informado?: Tiempos; tomado?: Tiempos };
	prpa?: FilaPrpa[];
	prpaMeses?: number;
	calidad?: {
		ok?: boolean;
		controles?: Record<string, any>;
		advertencias?: string[];
	};
	moratoria?: boolean;
	tipoPrestacion?: string;
	url?: string;
	causaNumber?: number;
	causaYear?: number;
	fuero?: string;
	movFecha?: string;
	extraidoEn?: string;
	ocr?: { paginas: number };
}

export interface Correcciones {
	fechas?: Partial<Record<"fad" | "cese" | "solicitud" | "alta" | "acuerdo" | "fallecimiento", string>>;
	impresos?: Partial<Record<"W" | "R" | "sumatoriaDep" | "sumatoriaAut" | "ingresoBase" | "PBU" | "PC" | "PAP", number | null>>;
	/** categorías de autónomos transcriptas: período (desde y hasta o meses) y la letra o la renta impresa */
	categorias?: { desde: string; hasta?: string; meses?: number; categoria?: string; renta?: number }[];
	tipoPrestacion?: string;
	periodoDep?: { desde: string; hasta: string };
	tiempos?: Tiempos;
	filas?: { periodo: string; importe: number; moneda?: string; hasta?: string; meses?: number }[];
	moratoria?: boolean;
}

export interface RevisionDoc {
	_id: string;
	estado: EstadoRevision;
	correcciones: Correcciones | null;
	nota: string | null;
	revisadoPor: string | null;
	actualizadoEn: string;
	creadoEn?: string;
	historial?: { estado: EstadoRevision; nota: string | null; por: string | null; en: string }[];
}

export type EstadoCarga = "pendiente" | "procesando" | "procesada" | "sin_hallazgos" | "error";

export const ESTADO_CARGA_LABEL: Record<EstadoCarga, string> = {
	pendiente: "Pendiente",
	procesando: "Procesando",
	procesada: "Procesada",
	sin_hallazgos: "Sin hallazgos",
	error: "Error",
};

export interface Carga {
	_id: string;
	estado: EstadoCarga;
	prpaId: string | null;
	causaId: string | null;
	causaNumber: number | null;
	causaYear: number | null;
	fuero?: string;
	tipo: string;
	bytes: number;
	nota: string | null;
	subidoPor: string | null;
	subidoEn: string;
	intentos: number;
	procesadoEn?: string;
	prpaIds?: string[];
	error?: string;
	resultado?: {
		escaneado?: boolean;
		engine?: string;
		hojasSica?: number;
		detalleBeneficio?: number;
		anexos?: number;
		calidadOk?: number;
		avisos?: string[];
		segundos?: number;
	};
}

export interface CargasResponse {
	docs: Carga[];
	total: number;
	page: number;
	limit: number;
	pages: number;
}

// ── Lectura campo por campo y beneficios en revisión (estado «insumo») ─────────────────────────────────────────────
export type EstadoCampo = "leido" | "dudoso" | "falta" | "corregido" | "no_aplica";

export const ESTADO_CAMPO_LABEL: Record<EstadoCampo, string> = {
	leido: "Leído",
	dudoso: "Dudoso",
	falta: "Falta",
	corregido: "Corregido a mano",
	no_aplica: "No aplica",
};

export interface CampoLectura {
	grupo: "fechas" | "prestacion" | "tiempos" | "impresos";
	clave: string;
	etiqueta: string;
	valor: string | number | boolean | null;
	estado: EstadoCampo;
	/** por qué falta o es dudoso */
	motivo?: string;
	/** sin este dato el evaluador no puede juzgar el caso */
	requerido?: boolean;
	/** lo que se había leído, cuando el revisor lo corrigió */
	leido?: string | number | boolean | null;
	/** nota del evaluador sobre el componente que sale de este dato */
	evaluador?: string;
}

export interface BloqueFilas {
	leidas: number | null;
	esperadas: number | null;
	huecos: string[];
	dudosas: string[];
	nDudosas: number;
	sinActualizado: number;
	fueraDelPeriodo: number;
	fechasInconsistentes: number;
	suma: number | null;
	sumaImpresa: number | null;
	diferencia: number | null;
	sumaCierra: boolean | null;
	estado: EstadoCampo;
	motivos: string[];
	corregidas?: number;
}

export interface BloqueCategorias {
	leidas: number | null;
	nDudosas: number;
	sinCategoria: number | null;
	sinPeriodo: number | null;
	suma: number | null;
	sumaImpresa: number | null;
	diferencia: number | null;
	sumaCierra: boolean | null;
	estado: EstadoCampo;
	motivos: string[];
	corregidas?: number;
}

export interface BloqueConceptos {
	n: number | null;
	calculado: number | null;
	impreso: number | null;
	cierra: boolean | null;
	estado: EstadoCampo;
	motivo?: string;
}

export interface DiagnosticoLectura {
	campos: CampoLectura[];
	bloques: { filas: BloqueFilas; categorias: BloqueCategorias; conceptos: { mensual: BloqueConceptos; retroactivo: BloqueConceptos } };
	resumen: { leidos: number; dudosos: number; faltan: number; corregidos: number };
	faltan: string[];
	dudosos: string[];
}

export interface CausaIdentificacion {
	_id: string;
	number?: number;
	year?: number;
	caratula?: string;
	juzgado?: number | null;
	secretaria?: number | null;
	fuero?: string;
	objeto?: string;
}

export interface CasoDetalle {
	evaluacion: CasoListItem | null;
	prpa: PrpaDetalle | null;
	revision: RevisionDoc | null;
	cargas?: Carga[];
	/** id del PRPA que reemplazó a esta lectura (carga del original) */
	reemplazo?: string | null;
	/** identificadores de la causa (expediente, carátula, juzgado) */
	causa?: CausaIdentificacion | null;
	/** beneficios que el registro por causa le conoce al expediente, con su constancia canónica */
	beneficios?: { fadMes: string; canonica: string; estado: string; copias: number }[];
	/** lo leído campo por campo: qué se extrajo, qué es dudoso y qué falta (solo constancias) */
	diagnostico?: DiagnosticoLectura | null;
}

export type ClasePrestacion = "general" | "moratoria" | "pension" | "invalidez" | "anticipada" | "edad_avanzada" | "otra" | "sin_leer";

/** Beneficio en revisión: la constancia canónica del beneficio, con los identificadores de la causa y de la constancia. */
export interface BeneficioRevision {
	_id: string;
	estado: EstadoCaso;
	causaId: string | null;
	causaNumber: number | null;
	causaYear: number | null;
	fuero: string;
	juzgado: number | null;
	secretaria: number | null;
	caratula: string | null;
	tipoPrestacion: string | null;
	clase: ClasePrestacion;
	moratoria: boolean;
	pension: boolean;
	fadMes: string | null;
	motivos: MotivoRevision[];
	causas: string[];
	revisionEstado: EstadoRevision | null;
	faltan: string[];
	dudosos: string[];
	lectura: DiagnosticoLectura["resumen"];
	movFecha: string | null;
	movOrigen: string | null;
	hojaIdx: number | null;
	paginas: number[];
	url: string | null;
	docKey: string | null;
	extraidoEn: string | null;
	evaluadoEn: string | null;
	canonica: boolean;
	copias: number;
	cargas: number;
	cargaEstado: EstadoCarga | null;
}

export type OrdenBeneficios =
	| "-expediente"
	| "expediente"
	| "pendientes"
	| "-pendientes"
	| "-fad"
	| "fad"
	| "-movFecha"
	| "movFecha"
	| "caratula";

export interface BeneficiosRevisionParams {
	alcance?: "beneficios" | "constancias";
	motivo?: MotivoRevision | "ninguno";
	clase?: ClasePrestacion;
	anio?: string;
	fadAnio?: string;
	falta?: string;
	dudoso?: string;
	revision?: "sin_revisar" | "corregida";
	carga?: "con";
	q?: string;
	orden?: OrdenBeneficios;
	page?: number;
	limit?: number;
	refrescar?: "1";
}

export interface BeneficiosRevisionResponse {
	docs: BeneficioRevision[];
	total: number;
	page: number;
	limit: number;
	pages: number;
	alcance: "beneficios" | "constancias";
	universo: { beneficios: number; constancias: number };
	facetas: Record<"motivo" | "clase" | "anio" | "fadAnio" | "falta" | "dudoso" | "revision", Record<string, number>>;
	etiquetas: { clases: Record<string, string>; campos: Record<string, string> };
	indiceEn: string;
}

export interface Regla {
	id: string;
	nombre: string;
	norma: string;
	normaConfirmada: boolean;
	opcion: string;
	anses: string;
}

export interface PasadaResumen {
	_id: string;
	evaluados: number;
	nuevos: number;
	totalPrpa: number;
	porEstado: Record<string, number>;
	revision?: { requerida: number; porMotivo: Record<string, number> };
	segundos: number;
	versionHub: string | null;
	motorVersion: string;
}

export interface FilasAuditoria {
	ok: number;
	sinTope14: number;
	sinTope9: number;
	alAcuerdo: number;
	corregida: number;
	desalineada: number;
	sinExplicar: number;
	/** de las corregidas, por importe en una moneda más vieja que la del rótulo (× 1.000.000) */
	moneda?: number;
	/** renglones de varios meses revisados */
	renglones?: number;
	factorAcuerdo?: number;
}

export interface ResumenResponse {
	ultima:
		| (PasadaResumen & {
				acumulado?: Record<string, number>;
				desviosAcumulados?: Record<string, number>;
				desviosFilaAcumulados?: Record<string, { casos: number; filas: number }>;
				filasAcumuladas?: FilasAuditoria;
				reglas?: Regla[];
		  })
		| null;
	historial: PasadaResumen[];
	estados: Record<string, number>;
	revision: { requerida: number; revisadas: number; porMotivo: Record<string, number>; porEstado: Record<string, number> };
	reglas: Regla[];
}

export interface DesviosResponse {
	desvios: { regla: string; valor: unknown; n: number; casos: string[] }[];
	abiertos: { componente: string; conMotivoOcr: boolean; n: number }[];
}

// ── Evaluador BlueCorp (anexos del haber de caja de las liquidaciones de programa) ─────────────────────────────────
export type VistaPrograma = "sinFad" | "sinTope14" | "abiertos" | "todos";

/** Conteos por fila del anexo frente al motor (perfil bluecorp). */
export interface FilasPrograma {
	filas: number;
	ok: number;
	res298: number;
	moneda: number;
	coefDistinto: number;
	tope9: number;
	sinTope9: number;
	/** el motor y la columna que suma de BlueCorp topean la actualizada igual */
	tope14: number;
	/** el motor topea (máximo a la cesación) y BlueCorp no */
	sinTope14: number;
	/** BlueCorp topea y el motor no */
	tope14SinNorma: number;
}

/** Fila donde el motor y BlueCorp topean distinto (detalle guardado por el evaluador). */
export interface FilaTope14 {
	clase: "sinTope14" | "tope14SinNorma";
	periodo: string;
	importe: number;
	topeArt9: number | null;
	coeficiente: number | null;
	actualizada: number;
	otrosTopes: number | null;
	computada: number | null;
	coeficienteMotor: number | null;
	topeMotor: number | null;
	actualizadaMotor: number | null;
}

export interface ImpresosPrograma {
	W?: number | null;
	Wactualizado?: number | null;
	sumatoria?: number | null;
	R?: number | null;
	PBU?: number | null;
	PC?: number | null;
	PAP?: number | null;
}

export interface AnexoListItem {
	_id: string;
	fadMes: string | null;
	estado: EstadoCaso;
	componentes: Partial<Record<Componente, ComponenteEval>>;
	desvios: Desvio[];
	causas: string[];
	filas?: FilasPrograma;
	impresos?: ImpresosPrograma;
	causaYear?: number;
	res298?: boolean;
	evaluadoEn?: string;
}

export interface AnexosParams {
	vista?: VistaPrograma;
	estado?: string;
	componente?: Componente;
	page?: number;
	limit?: number;
}

export interface AnexosResponse {
	docs: AnexoListItem[];
	total: number;
	page: number;
	limit: number;
	pages: number;
}

export interface ProgramaResumenResponse {
	ultima: {
		_id: string;
		motorVersion: string;
		versionHub: string | null;
		totalAnexos: number;
		evaluados: number;
		porEstado: Record<string, number>;
		porDesvio: Record<string, number>;
		porCausa: Record<string, number>;
		filas: FilasPrograma;
		componentes: Record<string, Record<string, number>>;
		segundos: number;
	} | null;
	estados: Record<string, number>;
	vistas: Record<VistaPrograma, number>;
	filasSinTope14: number;
}

export interface FilaAnexo {
	periodo: string;
	dias?: number;
	importe: number;
	moneda?: string;
	topeArt9?: number | null;
	coeficiente?: number | null;
	actualizada?: number | null;
	actualizadaTopeada?: number | null;
	computada?: number | null;
	marca?: string;
}

export interface AnexoDetalle {
	evaluacion: (AnexoListItem & { filasTope14?: FilaTope14[] }) | null;
	prpa: {
		_id: string;
		version?: string;
		fechas?: Record<string, string | null>;
		impresos?: ImpresosPrograma & Record<string, unknown>;
		prpa?: FilaAnexo[];
		anexo?: Record<string, any>;
		calidad?: { ok?: boolean; advertencias?: string[]; huecos?: number; periodoDesde?: string; periodoHasta?: string };
		url?: string;
		causaNumber?: number;
		causaYear?: number;
		movFecha?: string;
		extraidoEn?: string;
	} | null;
}

// ── Listados de conceptos para evaluar (apartamientos de ANSES y diferencias sin explicar) ─────────────────────────
export type GrupoLista = "apartamiento" | "sinExplicar" | "diferencia";
export type ClaveConcepto = "complementoMinimo" | "descuentoMaximo" | "zonaAustral" | "haberAlMinimo";

export interface ConceptoMedido {
	impreso: number;
	motor: number;
	e: number | null;
	estado: string;
	mes: string | null;
	origen: string | null;
	/** el bruto impreso sale del total más la obra social, o de la obra social sola, y no de los renglones */
	lectura?: "total" | "obraSocial";
	renglones?: number;
}

export interface ListaConceptos {
	id: string;
	grupo: GrupoLista;
	titulo: string;
	descripcion: string;
	n: number;
}

export interface ConceptoListItem {
	_id: string;
	estado: EstadoCaso;
	fadMes: string | null;
	moratoria?: boolean;
	conceptos: Partial<Record<ClaveConcepto, ConceptoMedido>>;
	causaNumber: number | null;
	causaYear: number | null;
	juzgado: number | string | null;
	acuerdoMes: string | null;
	altaMes: string | null;
	tipoPrestacion: string | null;
	anios: number | null;
	totalMensual: number | null;
	descuentoOS: number | null;
}

export interface ConceptosResponse {
	listas: ListaConceptos[];
	lista: string;
	soloBase: boolean;
	docs: ConceptoListItem[];
	total: number;
	page: number;
	limit: number;
	pages: number;
}

const BASE = "/api/hc-relevamiento";

const HcRelevamientoService = {
	async getResumen(historial = 48): Promise<ResumenResponse> {
		const res = await workersAxios.get<{ success: boolean; data: ResumenResponse }>(`${BASE}/resumen`, { params: { historial } });
		return res.data.data;
	},

	async listCasos(params: CasosParams = {}): Promise<CasosResponse> {
		const res = await workersAxios.get<{ success: boolean; data: CasosResponse }>(`${BASE}/casos`, { params });
		return res.data.data;
	},

	/** Beneficios cuya constancia quedó en «insumo» (la lectura no alcanza para juzgarlos), con filtros y orden. */
	async listBeneficiosRevision(params: BeneficiosRevisionParams = {}): Promise<BeneficiosRevisionResponse> {
		const res = await workersAxios.get<{ success: boolean; data: BeneficiosRevisionResponse }>(`${BASE}/revision/beneficios`, {
			params,
			timeout: 60000,
		});
		return res.data.data;
	},

	async getCaso(id: string): Promise<CasoDetalle> {
		const res = await workersAxios.get<{ success: boolean; data: CasoDetalle }>(`${BASE}/casos/${id}`);
		return res.data.data;
	},

	async guardarRevision(
		id: string,
		body: { estado: EstadoRevision; correcciones?: Correcciones; nota?: string },
	): Promise<RevisionDoc | null> {
		const res = await workersAxios.put<{ success: boolean; data: RevisionDoc | null }>(`${BASE}/casos/${id}/revision`, body);
		return res.data.data;
	},

	/** Sube el PRPA original (PDF, JPG o PNG, hasta 30 MB) para un caso existente o para una causa por número y año. */
	async subirCarga(
		archivo: File,
		destino: { prpaId?: string; causaNumber?: number; causaYear?: number; nota?: string },
	): Promise<{ carga: Carga; duplicada: boolean }> {
		const res = await workersAxios.post<{ success: boolean; data: Carga; duplicada?: boolean }>(`${BASE}/cargas`, archivo, {
			params: destino,
			headers: { "Content-Type": archivo.type || "application/pdf" },
			timeout: 180000,
		});
		return { carga: res.data.data, duplicada: !!res.data.duplicada };
	},

	async listCargas(params: { estado?: EstadoCarga; page?: number; limit?: number } = {}): Promise<CargasResponse> {
		const res = await workersAxios.get<{ success: boolean; data: CargasResponse }>(`${BASE}/cargas`, { params });
		return res.data.data;
	},

	async getDesvios(): Promise<DesviosResponse> {
		const res = await workersAxios.get<{ success: boolean; data: DesviosResponse }>(`${BASE}/desvios`);
		return res.data.data;
	},

	async listConceptos(params: { lista?: string; soloBase?: boolean; page?: number; limit?: number } = {}): Promise<ConceptosResponse> {
		const { soloBase, ...resto } = params;
		const res = await workersAxios.get<{ success: boolean; data: ConceptosResponse }>(`${BASE}/conceptos`, {
			params: { ...resto, ...(soloBase ? { soloBase: 1 } : {}) },
		});
		return res.data.data;
	},

	async getProgramaResumen(): Promise<ProgramaResumenResponse> {
		const res = await workersAxios.get<{ success: boolean; data: ProgramaResumenResponse }>(`${BASE}/programa/resumen`);
		return res.data.data;
	},

	async listProgramaAnexos(params: AnexosParams = {}): Promise<AnexosResponse> {
		const res = await workersAxios.get<{ success: boolean; data: AnexosResponse }>(`${BASE}/programa/anexos`, { params });
		return res.data.data;
	},

	async getProgramaAnexo(id: string): Promise<AnexoDetalle> {
		const res = await workersAxios.get<{ success: boolean; data: AnexoDetalle }>(`${BASE}/programa/anexos/${id}`);
		return res.data.data;
	},
};

export default HcRelevamientoService;
