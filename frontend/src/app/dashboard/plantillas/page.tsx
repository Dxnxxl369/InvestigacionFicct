"use client";

import { useCallback, useEffect, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { useAuth } from "@/context/AuthContext";
import { api, PlantillaActividadDTO, PlantillaDTO, plantillasAPI } from "@/lib/api";
import { ArrowDown, ArrowUp, ChevronDown, Layers3, Plus, Save, Trash2, X } from "lucide-react";

const nuevaActividad = (): PlantillaActividadDTO => ({
  titulo: "", descripcion: "", tiposArchivosPermitidos: ".pdf, .docx",
  tamanoMaximoMb: 15, puntajeMaximo: 100, visibleJurados: false, entregaGrupal: false, adjuntos: [],
});
const nuevaPlantilla = (): PlantillaDTO => ({ titulo: "", descripcion: "", actividades: [nuevaActividad()] });
const campo = "w-full rounded-xl border border-line bg-paper-sunken px-3 py-2 text-sm text-ink outline-none focus:border-accent";
const normalizarBusqueda = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");

export default function PlantillasPage() {
  const { user, loading: authLoading } = useAuth();
  const autorizado = user?.rol === "ADMIN" || user?.rol === "DOCENTE";
  const [plantillas, setPlantillas] = useState<PlantillaDTO[]>([]);
  const [actual, setActual] = useState<PlantillaDTO | null>(null);
  const [moduloAbierto, setModuloAbierto] = useState(false);
  const [tareasAbiertas, setTareasAbiertas] = useState<Set<number>>(() => new Set());
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [subiendo, setSubiendo] = useState<number | null>(null);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    try {
      setCargando(true);
      setPlantillas(await plantillasAPI.listar());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron cargar las plantillas.");
    } finally { setCargando(false); }
  }, []);

  useEffect(() => { if (autorizado) void cargar(); }, [autorizado, cargar]);

  useEffect(() => {
    if (!autorizado || typeof window === "undefined") return;
    const onConfirmed = () => { void cargar(); };
    window.addEventListener("ficct:copiloto-confirmed", onConfirmed);
    return () => window.removeEventListener("ficct:copiloto-confirmed", onConfirmed);
  }, [autorizado, cargar]);


  const editar = (plantilla: PlantillaDTO) => {
    setActual(structuredClone(plantilla));
    setModuloAbierto(false);
    setTareasAbiertas(new Set());
    setMensaje(""); setError("");
  };
  const alternarTarea = (index: number) => setTareasAbiertas(prev => {
    const siguiente = new Set(prev);
    if (siguiente.has(index)) siguiente.delete(index);
    else siguiente.add(index);
    return siguiente;
  });
  const actualizarActividad = (index: number, cambios: Partial<PlantillaActividadDTO>) => {
    setActual(prev => prev && ({ ...prev, actividades: prev.actividades.map((a, i) => i === index ? { ...a, ...cambios } : a) }));
  };
  const moverActividad = (index: number, desplazamiento: number) => {
    if (!actual || index + desplazamiento < 0 || index + desplazamiento >= actual.actividades.length) return;
    setTareasAbiertas(abiertas => {
      const siguiente = new Set(abiertas);
      const primera = abiertas.has(index);
      const segunda = abiertas.has(index + desplazamiento);
      if (primera) siguiente.add(index + desplazamiento); else siguiente.delete(index + desplazamiento);
      if (segunda) siguiente.add(index); else siguiente.delete(index);
      return siguiente;
    });
    setActual(prev => {
      if (!prev) return prev;
      const actividades = [...prev.actividades];
      [actividades[index], actividades[index + desplazamiento]] = [actividades[index + desplazamiento], actividades[index]];
      return { ...prev, actividades };
    });
  };
  const quitarActividad = (index: number) => {
    setActual(prev => prev && ({ ...prev, actividades: prev.actividades.filter((_, i) => i !== index) }));
    setTareasAbiertas(prev => new Set(Array.from(prev).filter(i => i !== index).map(i => i > index ? i - 1 : i)));
  };
  const subirAdjunto = async (index: number, file?: File) => {
    if (!file) return;
    if ((actual?.actividades[index].adjuntos?.length || 0) >= 10) { setError("MÃ¡ximo 10 adjuntos por tarea."); return; }
    try {
      setSubiendo(index); setError("");
      const subido = await api.uploadArchivo(file);
      setActual(prev => prev && ({ ...prev, actividades: prev.actividades.map((a, i) => i === index
        ? { ...a, adjuntos: [...(a.adjuntos || []), { nombre: subido.originalFilename || file.name,
            ruta: subido.url || subido.relativePath, tamanoBytes: subido.size }] } : a) }));
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo subir el archivo."); }
    finally { setSubiendo(null); }
  };

  const guardar = async () => {
    if (!actual?.titulo.trim()) { setError("Escribe el nombre del mÃ³dulo."); return; }
    if (actual.actividades.length === 0) { setError("Agrega al menos una tarea a la plantilla."); return; }
    if (actual.actividades.some(a => !a.titulo.trim())) { setError("Todas las tareas deben tener nombre."); return; }
    try {
      setGuardando(true); setError("");
      const guardada = actual.id
        ? await plantillasAPI.actualizar(actual.id, actual)
        : await plantillasAPI.crear(actual);
      await cargar();
      setActual(guardada);
      setMensaje("Plantilla guardada. Las convocatorias nuevas usarÃ¡n esta versiÃ³n.");
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar."); }
    finally { setGuardando(false); }
  };

  const eliminar = async (plantilla: PlantillaDTO) => {
    if (!plantilla.id || !window.confirm(`Â¿Eliminar la plantilla â€œ${plantilla.titulo}â€? Se eliminarÃ¡ del catÃ¡logo; las convocatorias existentes conservarÃ¡n sus mÃ³dulos y tareas.`)) return;
    try {
      await plantillasAPI.eliminar(plantilla.id);
      if (actual?.id === plantilla.id) setActual(null);
      await cargar();
      setMensaje("Plantilla eliminada del catÃ¡logo.");
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo eliminar."); }
  };

  return <DashboardLayout>
    <main className="mx-auto w-full max-w-7xl p-5 md:p-8 text-ink">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-accent">ConfiguraciÃ³n acadÃ©mica</p>
          <h1 className="mt-1 text-3xl font-bold">Plantillas</h1>
          <p className="mt-2 text-sm text-ink-soft">Crea mÃ³dulos reutilizables para que el responsable seleccione cuÃ¡les agregar al crear cada convocatoria.</p>
        </div>
        {autorizado && <div className="flex gap-2">
          <button type="button" onClick={() => editar(nuevaPlantilla())} className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white"><Plus size={17} /> Nueva plantilla</button>
        </div>}
      </div>
      {!authLoading && !autorizado && <div className="rounded-xl border border-line bg-paper-raised p-6">Esta secciÃ³n es exclusiva para administradores y docentes.</div>}
      {autorizado && <>
        {error && <div role="alert" className="mb-4 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950">{error}</div>}
        {mensaje && <div role="status" className="mb-4 rounded-xl border border-green-300 bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950">{mensaje}</div>}
        <div className="grid gap-5 lg:grid-cols-[290px_minmax(0,1fr)]">
          <section className="rounded-2xl border border-line bg-paper-raised p-4">
            <h2 className="mb-3 font-bold">Plantillas existentes</h2>
            {cargando && <p className="text-sm text-ink-soft">Cargando...</p>}
            {!cargando && plantillas.length === 0 && <p className="text-sm text-ink-soft">AÃºn no hay plantillas.</p>}
            <div className="space-y-2">
              {plantillas.map(p => <div key={p.id} className={`rounded-xl border p-3 ${actual?.id === p.id ? "border-accent bg-accent/10" : "border-line"}`}>
                <button type="button" onClick={() => editar(p)} className="w-full text-left">
                  <span className="flex items-center gap-2 font-semibold"><Layers3 size={16} className="text-accent" /> {p.titulo}</span>
                  <span className="mt-1 block text-xs text-ink-soft">{p.actividades.length} tarea{p.actividades.length === 1 ? "" : "s"}</span>
                </button>
                <button type="button" onClick={() => void eliminar(p)} className="mt-2 flex items-center gap-1 text-xs text-red-600 hover:underline"><Trash2 size={13} /> Eliminar</button>
              </div>)}
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-paper-raised p-5">
            {!actual ? <div className="flex min-h-64 flex-col items-center justify-center text-center text-ink-soft"><Layers3 size={34} className="mb-3 text-accent" /><p>Selecciona una plantilla para editarla o crea una nueva.</p></div> : <>
              <div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-bold">{actual.id ? "Editar plantilla" : "Nueva plantilla"}</h2><button type="button" onClick={() => setActual(null)} aria-label="Cerrar editor"><X size={18} /></button></div>
              <div className="rounded-xl border border-line">
                <button type="button" aria-expanded={moduloAbierto} aria-controls="datos-modulo-plantilla" onClick={() => setModuloAbierto(prev => !prev)} className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-paper-sunken/50">
                  <span className="min-w-0"><span className="block text-sm font-bold">Nombre y descripciÃ³n del mÃ³dulo</span><span className="mt-0.5 block truncate text-xs text-ink-soft">{actual.titulo || "MÃ³dulo sin nombre"}</span></span>
                  <ChevronDown size={18} className={`shrink-0 transition-transform ${moduloAbierto ? "rotate-180" : ""}`} />
                </button>
                {moduloAbierto && <div id="datos-modulo-plantilla" className="grid gap-4 border-t border-line p-4 md:grid-cols-2">
                  <label className="text-sm font-semibold">Nombre del mÃ³dulo *<input className={`${campo} mt-1`} value={actual.titulo} maxLength={180} onChange={e => setActual({ ...actual, titulo: e.target.value })} /></label>
                  <label className="text-sm font-semibold">DescripciÃ³n del mÃ³dulo<textarea className={`${campo} mt-1`} rows={2} value={actual.descripcion || ""} onChange={e => setActual({ ...actual, descripcion: e.target.value })} /></label>
                </div>}
              </div>
              <div className="my-5 flex items-center justify-between border-b border-line pb-2"><h3 className="font-bold">Tareas del mÃ³dulo</h3><button type="button" onClick={() => setActual({ ...actual, actividades: [...actual.actividades, nuevaActividad()] })} className="flex items-center gap-1 text-sm font-semibold text-accent"><Plus size={15} /> Agregar tarea</button></div>
              {actual.actividades.length === 0 && <p className="mb-4 text-sm text-red-600">Agrega al menos una tarea para guardar la plantilla.</p>}
              <div className="space-y-3">{actual.actividades.map((a, i) => <div key={`${a.id || "nueva"}-${i}`} className="rounded-xl border border-line bg-paper-sunken/40">
                <div className="flex items-center gap-2 p-3">
                  <button type="button" aria-expanded={tareasAbiertas.has(i)} aria-controls={`datos-tarea-plantilla-${i}`} onClick={() => alternarTarea(i)} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left hover:bg-paper-sunken">
                    <ChevronDown size={17} className={`shrink-0 transition-transform ${tareasAbiertas.has(i) ? "rotate-180" : ""}`} />
                    <span className="min-w-0"><span className="block text-xs font-semibold text-ink-soft">Tarea {i + 1}</span><span className="block truncate text-sm font-bold">{a.titulo || "Tarea sin nombre"}</span></span>
                  </button>
                  <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={() => moverActividad(i, -1)} disabled={i === 0} aria-label="Subir tarea" className="disabled:opacity-30"><ArrowUp size={16} /></button>
                  <button type="button" onClick={() => moverActividad(i, 1)} disabled={i === actual.actividades.length - 1} aria-label="Bajar tarea" className="disabled:opacity-30"><ArrowDown size={16} /></button>
                  <button type="button" onClick={() => quitarActividad(i)} aria-label="Eliminar tarea" className="text-red-600"><Trash2 size={16} /></button>
                </div></div>
                {tareasAbiertas.has(i) && <div id={`datos-tarea-plantilla-${i}`} className="border-t border-line p-4">
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="text-xs font-semibold">Nombre de la tarea *<input className={`${campo} mt-1`} value={a.titulo} maxLength={180} onChange={e => actualizarActividad(i, { titulo: e.target.value })} /></label>
                  <label className="text-xs font-semibold">Formatos permitidos<input className={`${campo} mt-1`} value={a.tiposArchivosPermitidos || ""} placeholder=".pdf, .docx" onChange={e => actualizarActividad(i, { tiposArchivosPermitidos: e.target.value })} /></label>
                  <label className="text-xs font-semibold md:col-span-2">DescripciÃ³n e indicaciones<textarea className={`${campo} mt-1`} rows={2} value={a.descripcion || ""} onChange={e => actualizarActividad(i, { descripcion: e.target.value })} /></label>
                  <label className="text-xs font-semibold">TamaÃ±o mÃ¡ximo (MB)<input type="number" min={1} className={`${campo} mt-1`} value={a.tamanoMaximoMb ?? 15} onChange={e => actualizarActividad(i, { tamanoMaximoMb: Number(e.target.value) })} /></label>
                  <label className="text-xs font-semibold">Puntaje mÃ¡ximo<input type="number" min={0} step="0.1" className={`${campo} mt-1`} value={a.puntajeMaximo ?? 100} onChange={e => actualizarActividad(i, { puntajeMaximo: Number(e.target.value) })} /></label>
                </div>
                <div className="mt-3 grid gap-3 rounded-xl border border-line bg-paper p-3 md:grid-cols-3">
                  <div className="md:col-span-3 text-xs font-bold text-ink">
                    Fechas globales precargadas (opcional)
                    <span className="ml-2 font-normal text-ink-soft">Se aplican a aulas nuevas y aulas activas cuya tarea no haya sido editada individualmente.</span>
                  </div>
                  <label className="text-xs font-semibold">
                    Apertura / HabilitaciÃ³n
                    <input type="datetime-local" className={`${campo} mt-1`} value={a.fechaHabilitacion ? a.fechaHabilitacion.slice(0, 16) : ""} onChange={e => actualizarActividad(i, { fechaHabilitacion: e.target.value || null })} />
                  </label>
                  <label className="text-xs font-semibold">
                    Fecha de entrega regular
                    <input type="datetime-local" className={`${campo} mt-1`} value={a.fechaEntrega ? a.fechaEntrega.slice(0, 16) : ""} onChange={e => actualizarActividad(i, { fechaEntrega: e.target.value || null })} />
                  </label>
                  <label className="text-xs font-semibold">
                    Fecha lÃ­mite / corte
                    <input type="datetime-local" className={`${campo} mt-1`} value={a.fechaLimite ? a.fechaLimite.slice(0, 16) : ""} onChange={e => actualizarActividad(i, { fechaLimite: e.target.value || null })} />
                  </label>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={a.visibleJurados} onChange={e => actualizarActividad(i, { visibleJurados: e.target.checked })} /> Visible para jurados</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={a.entregaGrupal} onChange={e => actualizarActividad(i, { entregaGrupal: e.target.checked })} /> Entrega grupal</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(a.habilitada)} onChange={e => actualizarActividad(i, { habilitada: e.target.checked })} /> Habilitar recepciÃ³n por defecto</label>
                </div>
                <div className="mt-4 border-t border-line pt-3">
                  <label className="text-xs font-bold">Archivos de indicaciones</label>
                  <input type="file" disabled={subiendo === i} onChange={e => { void subirAdjunto(i, e.target.files?.[0]); e.target.value = ""; }} className="mt-2 block w-full text-xs text-ink-soft" />
                  {subiendo === i && <p className="mt-1 text-xs text-ink-soft">Subiendo archivo...</p>}
                  {(a.adjuntos || []).map((adjunto, j) => <div key={`${adjunto.ruta}-${j}`} className="mt-2 flex items-center gap-2 rounded-lg bg-paper-sunken p-2 text-xs">
                    <span className="min-w-0 flex-1 truncate">{adjunto.nombre}</span>
                    <button type="button" aria-label={`Quitar ${adjunto.nombre}`} onClick={() => actualizarActividad(i, { adjuntos: a.adjuntos?.filter((_, k) => k !== j) })} className="text-red-600"><Trash2 size={14} /></button>
                  </div>)}
                </div>
                </div>}
              </div>)}</div>
              <p className="mt-4 text-xs text-ink-soft">Las tareas creadas desde una plantilla quedan ocultas hasta definir sus fechas en la convocatoria.</p>
              <button type="button" disabled={guardando} onClick={() => void guardar()} className="mt-5 flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"><Save size={16} /> {guardando ? "Guardando..." : "Guardar plantilla"}</button>
            </>}
          </section>
        </div>
      </>}
    </main>

  </DashboardLayout>;
}
