// Casos de liquidación previsional sueltos (prueba, 23/12/2026): acreditación manual al recibir el pago.
// Hub: admin-api /api/previsional-creditos (services/previsionalCreditosService.js).
import adminAxios from "utils/adminAxios";

export interface CuentaConCreditos {
	userId: string;
	email: string | null;
	acreditados: number;
	saldo: number;
	ultimaAcreditacion: string;
}

export interface Acreditacion {
	_id: string;
	cantidad: number;
	restantes: number;
	venceEl: string;
	origen: "manual" | "stripe";
	referencia?: string;
	nota?: string;
	anuladaEl?: string | null;
	createdAt: string;
}

export interface UsoCredito {
	_id: string;
	createdAt: string;
	gratisHasta?: string | null;
	veces: number;
	ultimaVez: string;
}

export interface DetalleCreditos {
	userId: string;
	email: string;
	saldo: number;
	venceEl: string | null;
	diasVariantes: number;
	acreditaciones: Acreditacion[];
	usos: UsoCredito[];
}

export interface ConfigCreditos {
	diasVariantes: number;
	mesesVigencia: number;
}

export async function listarCreditos(): Promise<{ data: CuentaConCreditos[]; config: ConfigCreditos }> {
	const res = await adminAxios.get("/api/previsional-creditos");
	return { data: res.data.data, config: res.data.config };
}

export async function detalleCreditos(email: string): Promise<DetalleCreditos> {
	const res = await adminAxios.get("/api/previsional-creditos/cuenta", { params: { email } });
	return res.data.data;
}

export async function acreditarCreditos(body: {
	email: string;
	cantidad: number;
	meses?: number;
	nota?: string;
	referencia?: string;
}): Promise<void> {
	await adminAxios.post("/api/previsional-creditos", body);
}

export async function anularAcreditacion(id: string): Promise<void> {
	await adminAxios.delete(`/api/previsional-creditos/${id}`);
}
