export type ColorSemaforo = "verde" | "ambar" | "rojo" | "gris" | "entregada";
export interface ReporteDia { fecha: string; avance: number }
export interface Semaforo { color: ColorSemaforo; motivo: string; fecha_estimada: string | null; ritmo: number | null; margen: number | null }
export interface Evaluacion { tardias: number; anticipadas: number; dias_anticipacion: number[]; puntuales: number; falsas_alarmas: number; anticipacion_media: number | null; deteccion: number | null; precision: number | null }
export function ddmm(f: string): string;
export function laborables(desde: string, hasta: string): number;
export function sumarLaborables(fecha: string, n: number): string;
export function porDia(reportes: ReporteDia[]): ReporteDia[];
export function semaforo(e: { estado: string; fecha_entrega: string; reportes: ReporteDia[]; hoy: string; factor?: number }): Semaforo;
export function factorHistorico(tareas: { reportes: ReporteDia[]; fecha_entregada: string }[]): number;
export function evaluarSemaforo(tareas: { fecha_entrega: string; fecha_entregada: string; reportes: ReporteDia[] }[], factor?: number): Evaluacion;
