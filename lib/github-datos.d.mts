export interface IssueGithub { numero: number; titulo: string; descripcion: string | null; estado: "open" | "closed"; responsables: string[]; etiquetas: string[]; hito: { titulo: string; vence: string | null } | null; actualizado: string | null; cerrado: string | null; url: string | null }
export interface PrGithub { numero: number; titulo: string; estado: "abierto" | "borrador" | "integrado" | "cerrado"; autor: string | null; rama: string | null; actualizado: string | null; url: string | null }
export interface HitoGithub { numero: number; titulo: string; estado: "abierto" | "cerrado"; vence: string | null; abiertos: number; cerrados: number; avance: number | null; url: string | null }
export interface CommitGithub { sha: string; mensaje: string; autor: string | null; fecha: string | null; url: string | null }
export interface SugerenciaGithub { id_tarea: number; issue: number; estado_sugerido: "entregada" | "en_curso"; motivo: string }
export function loginGithub(valor: unknown): string | null;
export function numeroIssue(valor: unknown): number | null;
export function issuesDesde(datos: unknown): IssueGithub[];
export function prsDesde(datos: unknown): PrGithub[];
export function hitosDesde(datos: unknown): HitoGithub[];
export function commitsDesde(datos: unknown): CommitGithub[];
export function sugerenciasGithub(issues: IssueGithub[], tareas: { id_tarea: number; titulo: string; estado: string; github_issue: number | null }[]): SugerenciaGithub[];
export function responsableSugerido(issue: IssueGithub, usuarios: { id_usuario: number; github_login: string | null }[]): number | null;
