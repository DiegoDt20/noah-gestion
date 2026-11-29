import { redirect } from 'next/navigation';
import { exigirSesion } from '@/lib/auth';
import { proyectosDocumentos } from '@/lib/documentos';
import Cabecera from '@/components/Cabecera';
import DocumentosProyecto from '@/components/DocumentosProyecto';
export default async function Documentos(){const s = await exigirSesion();const proyectos=await proyectosDocumentos(s);return <div className="space-y-6"><Cabecera titulo="Documentos"/><DocumentosProyecto proyectos={proyectos} gestiona={['administrador','jefe_area'].includes(s.rol)}/></div>;}
