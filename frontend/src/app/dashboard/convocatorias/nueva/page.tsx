"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import DashboardLayout from "@/components/DashboardLayout";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { api, ConvocatoriaRequest, UserDTO, getMediaUrl, PlantillaDTO, plantillasAPI } from "@/lib/api";
import {
  Sparkles,
  Calendar,
  Users,
  CheckCircle2,
  AlertCircle,
  X,
  Plus,
  ArrowLeft,
  UploadCloud,
  Image as ImageIcon,
  ShieldCheck,
  Search,
  Check,
  Trash2,
  Save,
  RotateCcw,
  Presentation,
  Code2,
  Trophy,
  Microscope,
  FileText,
  ChevronRight,
  ChevronLeft,
  Circle,
  User,
  Layers,
  LayoutList,
} from "lucide-react";

const DRAFT_KEY = "ficct_convocatoria_nueva_draft";

import ConfirmarEliminacionModal from "@/components/moodle/modals/ConfirmarEliminacionModal";
import AgenteConvocatoriaModal from "@/components/moodle/modals/AgenteConvocatoriaModal";
function normalizeText(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

// Convertir base64 dataURL a File para subir cuando se decida guardar
function dataURLtoFile(dataurl: string, filename: string): File {
  const arr = dataurl.split(",");
  const mime = arr[0].match(/:(.*?);/)?.[1] || "image/jpeg";
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new File([u8arr], filename, { type: mime });
}

export default function NuevaConvocatoriaPage() {
  const router = useRouter();
  const { user, canEditModule } = useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const basesInputRef = useRef<HTMLInputElement>(null);

  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [viewMode, setViewMode] = useState<"steps" | "all">("steps");

  const [tipo, setTipo] = useState<"FERIA" | "HACKATHON" | "CONCURSO" | "INVESTIGACION">("HACKATHON");
  const [modalidadInscripcion, setModalidadInscripcion] = useState<"INDIVIDUAL" | "GRUPAL">("GRUPAL");
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");

  // Imagen Portada (Local vs URL)
  const [imageMode, setImageMode] = useState<"LOCAL" | "URL">("LOCAL");
  const [imagenPortada, setImagenPortada] = useState("");
  const [imagenNombre, setImagenNombre] = useState<string>("");
  const [archivoInformacion, setArchivoInformacion] = useState<File | null>(null);

  const [fechaFinInscripcion, setFechaFinInscripcion] = useState("2026-11-15");
  const [cuposMinEquipo, setCuposMinEquipo] = useState(1);
  const [cuposMaxEquipo, setCuposMaxEquipo] = useState(5);

  // Requisitos dinámicos
  const [requisitos, setRequisitos] = useState<string[]>([]);
  const [newReq, setNewReq] = useState("");

  // Asignación de docentes encargados
  const [availableDocentes, setAvailableDocentes] = useState<UserDTO[]>([]);
  const [selectedDocenteIds, setSelectedDocenteIds] = useState<number[]>([]);
  const [plantillas, setPlantillas] = useState<PlantillaDTO[]>([]);
  const [plantillaIds, setPlantillaIds] = useState<number[]>([]);
  const [searchDocente, setSearchDocente] = useState("");
  const [loadingEncargados, setLoadingEncargados] = useState(true);

  // LocalStorage Draft State
  const [lastSavedLocal, setLastSavedLocal] = useState<string | null>(null);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agenteModalOpen, setAgenteModalOpen] = useState(false);

  // 1. Cargar lista de docentes disponibles
  useEffect(() => {
    const fetchEncargados = async () => {
      try {
        setLoadingEncargados(true);
        const res = await api.getEncargadosDisponibles();
        setAvailableDocentes(res.docentes || []);
      } catch (err: any) {
        console.error("Error al cargar docentes:", err);
      } finally {
        setLoadingEncargados(false);
      }
    };
    fetchEncargados();
  }, []);

  useEffect(() => {
    plantillasAPI.listar().then(setPlantillas).catch((err) => {
      setError(err instanceof Error ? err.message : "No se pudieron cargar las plantillas.");
    });
  }, []);

  // 2. Restaurar borrador de LocalStorage al iniciar (si existe)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const savedDraftStr = localStorage.getItem(DRAFT_KEY);
      if (savedDraftStr) {
        const d = JSON.parse(savedDraftStr);
        if (d.titulo !== undefined) setTitulo(d.titulo);
        if (d.descripcion !== undefined) setDescripcion(d.descripcion);
        if (d.tipo) setTipo(d.tipo);
        if (d.modalidadInscripcion) setModalidadInscripcion(d.modalidadInscripcion);
        if (d.fechaFinInscripcion) setFechaFinInscripcion(d.fechaFinInscripcion);
        if (d.cuposMinEquipo !== undefined) setCuposMinEquipo(d.cuposMinEquipo);
        if (d.cuposMaxEquipo !== undefined) setCuposMaxEquipo(d.cuposMaxEquipo);
        if (d.requisitos && Array.isArray(d.requisitos)) setRequisitos(d.requisitos);
        if (d.selectedDocenteIds && Array.isArray(d.selectedDocenteIds)) setSelectedDocenteIds(d.selectedDocenteIds);
        if (Array.isArray(d.plantillaIds)) setPlantillaIds(d.plantillaIds);
        if (d.imagenPortada) setImagenPortada(d.imagenPortada);
        if (d.imagenNombre) setImagenNombre(d.imagenNombre);
        if (d.imageMode) setImageMode(d.imageMode);
        if (d.savedAt) setLastSavedLocal(d.savedAt);
        setHasRestoredDraft(true);
      }
    } catch (e) {
      console.error("Error al leer borrador local:", e);
    }
  }, []);

  // 3. Auto-guardar en LocalStorage cada vez que cambien los datos (sin saturar la base de datos)
  useEffect(() => {
    if (typeof window === "undefined") return;
    // No pisar si todo está completamente en blanco
    if (!titulo && !descripcion && requisitos.length === 0 && selectedDocenteIds.length === 0) return;
    const now = new Date().toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const draftData = {
      titulo,
      descripcion,
      tipo,
      modalidadInscripcion,
      fechaFinInscripcion,
      cuposMinEquipo,
      cuposMaxEquipo,
      requisitos,
      selectedDocenteIds,
      plantillaIds,
      imagenPortada,
      imagenNombre,
      imageMode,
      savedAt: now,
    };
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draftData));
      setLastSavedLocal(now);
    } catch (e) {
      console.warn("No se pudo guardar en localStorage (posible límite de espacio):", e);
    }
  }, [
    titulo,
    descripcion,
    tipo,
    modalidadInscripcion,
    fechaFinInscripcion,
    cuposMinEquipo,
    cuposMaxEquipo,
    requisitos,
    selectedDocenteIds,
    plantillaIds,
    imagenPortada,
    imagenNombre,
    imageMode,
  ]);

  const descartarBorradorLocal = () => {
    if (confirm("¿Estás seguro de descartar el borrador local? Se restablecerán los valores iniciales.")) {
      localStorage.removeItem(DRAFT_KEY);
      setTitulo("Feria de Ingeniería 2026");
      setDescripcion("Exposición anual de proyectos estudiantiles de todas las carreras de la facultad.");
      setTipo("FERIA");
      setFechaFinInscripcion("2026-10-30");
      setCuposMinEquipo(1);
      setCuposMaxEquipo(4);
      setRequisitos([
        "Estudiante regular de la FICCT",
        "Promedio acumulado ≥ 70",
        "Carta de aval del docente guía",
      ]);
      setSelectedDocenteIds([]);
      setPlantillaIds([]);
      setImagenPortada("");
      setImagenNombre("");
      setImageMode("LOCAL");
      setHasRestoredDraft(false);
      setLastSavedLocal(null);
      toast("Borrador local descartado", "info");
    }
  };

  const addRequisito = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (newReq.trim() && !requisitos.includes(newReq.trim())) {
      setRequisitos([...requisitos, newReq.trim()]);
      setNewReq("");
    }
  };

  const removeRequisito = (index: number) => {
    setRequisitos(requisitos.filter((_, i) => i !== index));
  };

  // Manejo de imagen local en memoria (Base64) - NO satura la base de datos ni el servidor hasta confirmar
  const handleLocalImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      setError("La imagen no debe superar los 8MB para almacenamiento temporal.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      setImagenPortada(base64);
      setImagenNombre(file.name);
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  // Toggle de selección docente (soporta N docentes)
  const handleToggleDocente = (id: number) => {
    setSelectedDocenteIds((prev) =>
      prev.includes(id) ? prev.filter((dId) => dId !== id) : [...prev, id]
    );
  };

  const applyQuickCloseDays = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    setFechaFinInscripcion(`${yyyy}-${mm}-${dd}`);
  };

  const applyQuickRequisito = (texto: string) => {
    setRequisitos((prev) => (prev.includes(texto) ? prev : [...prev, texto]));
  };

  const handleSubmit = async (estado: "BORRADOR" | "PUBLICADA") => {
    setError(null);
    if (!titulo.trim()) {
      setError("El título de la convocatoria es obligatorio.");
      return;
    }
    if (!descripcion.trim()) {
      setError("La descripción de la convocatoria es obligatoria.");
      return;
    }
    if (plantillaIds.length === 0) {
      setError("Selecciona al menos una plantilla para la convocatoria.");
      return;
    }
    if (modalidadInscripcion === "GRUPAL" && (cuposMinEquipo < 1 || cuposMaxEquipo < cuposMinEquipo || cuposMaxEquipo > 50)) {
      setError("La inscripción grupal requiere entre 1 y 50 integrantes y un máximo igual o mayor que el mínimo.");
      return;
    }

    setLoading(true);
    try {
      let finalImageUrl: string | undefined = imagenPortada.trim() || undefined;
      const documento = archivoInformacion ? await api.uploadArchivo(archivoInformacion) : null;

      // Si la imagen es un Base64 local, ahora sí la subimos al servidor para persistirla
      if (imagenPortada && imagenPortada.startsWith("data:image/")) {
        try {
          const fileToUpload = dataURLtoFile(imagenPortada, imagenNombre || "portada_convocatoria.jpg");
          const uploadRes = await api.uploadImagen(fileToUpload);
          finalImageUrl = uploadRes.relativePath;
        } catch (uploadErr) {
          console.warn("No se pudo subir al storage físico, se continuará:", uploadErr);
        }
      }

      const fechaValida = /^\d{4}-\d{2}-\d{2}$/.test(fechaFinInscripcion.trim())
        ? fechaFinInscripcion.trim()
        : undefined;

      const payload: ConvocatoriaRequest = {
        titulo: titulo.trim(),
        descripcion: descripcion.trim(),
        tipo,
        modalidadInscripcion,
        fechaCierre: fechaValida,
        tamanoEquipo: modalidadInscripcion === "GRUPAL" ? (
          cuposMinEquipo === cuposMaxEquipo
            ? `Hasta ${cuposMaxEquipo} integrantes`
            : `${cuposMinEquipo} a ${cuposMaxEquipo} integrantes`) : undefined,
        maxIntegrantesFeria: modalidadInscripcion === "GRUPAL" ? cuposMaxEquipo : undefined,
        imagenPortada: finalImageUrl,
        archivoInformacionUrl: documento?.relativePath,
        archivoInformacionNombre: archivoInformacion?.name,
        requisitos: requisitos,
        docenteIds: selectedDocenteIds,
        plantillaIds,
      };

      const creada = await api.createConvocatoria(payload);

      // Asignar participantes en backend (garantía de compatibilidad total con cualquier versión del servidor)
      if (creada.id) {
        const assignPromises = [
          ...selectedDocenteIds.map((dId) =>
            api.designarParticipante(creada.id, { usuarioId: dId, rol: "DOCENTE" }).catch(() => {})
          ),
        ];
        await Promise.all(assignPromises);

        if (estado === "PUBLICADA") {
          await api.publicarConvocatoria(creada.id);
        }
      }

      // Limpiar borrador local tras guardar exitosamente en la base de datos
      localStorage.removeItem(DRAFT_KEY);

      if (estado === "PUBLICADA") {
        toast("Convocatoria creada y publicada exitosamente en el portal", "success");
      } else {
        toast("Borrador guardado exitosamente en el sistema con sus encargados", "success");
      }
      router.push("/dashboard/convocatorias");
    } catch (err: any) {
      setError(err.message || "Error al registrar la convocatoria");
      setLoading(false);
    }
  };

  const tipoLabelMap: Record<string, string> = {
    FERIA: "Feria de ingeniería",
    HACKATHON: "Hackathon",
    CONCURSO: "Concurso",
    INVESTIGACION: "Investigación",
  };

  // Filtrado flexible e insensible a acentos
  const qDoc = normalizeText(searchDocente);
  const filteredDocentes = availableDocentes.filter((d) => {
    if (!qDoc) return true;
    const full = normalizeText(`${d.nombre} ${d.apellido}`);
    const email = normalizeText(d.email);
    return full.includes(qDoc) || email.includes(qDoc);
  });

  const selectedDocentesObj = availableDocentes.filter((d) => selectedDocenteIds.includes(d.id));

  if (!canEditModule("CONVOCATORIAS")) {
    return (
      <DashboardLayout>
        <div className="p-8 text-center bg-paper-raised border border-line rounded-xl">
          <AlertCircle className="w-10 h-10 text-red-600 mx-auto mb-2" />
          <h2 className="font-serif text-lg text-ink font-semibold">Acceso Denegado</h2>
          <p className="text-xs text-ink-soft mt-1">
            Tu rol actual no cuenta con permisos para crear convocatorias.
          </p>
        </div>
      </DashboardLayout>
    );
  }

  const configChecks = [
    { label: "Título y descripción definidos", ok: titulo.trim().length >= 3 },
    { label: "Modalidad y fecha de cierre", ok: !!fechaFinInscripcion },
    { label: "Portada o bases adjuntas (opcional)", ok: !!imagenPortada || !!archivoInformacion },
    { label: "Al menos 1 docente encargado", ok: selectedDocenteIds.length > 0 },
  ];
  const completedChecksCount = configChecks.filter((c) => c.ok).length;

  return (
    <DashboardLayout>
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Cabecera y Estado LocalStorage */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <button
              onClick={() => router.back()}
              className="inline-flex items-center gap-1.5 text-xs text-ink-soft hover:text-accent font-medium mb-3 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Volver a Convocatorias
            </button>
            <span className="block text-xs font-semibold text-ink-faint tracking-wider uppercase">
              Gestión de Convocatorias y Ferias
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl font-normal text-ink mt-0.5">
              Nueva Convocatoria
            </h1>
            <p className="text-xs text-ink-soft mt-1">
              Configura los parámetros en 4 pasos claros con previsualización en vivo siempre visible.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
            <div className="inline-flex items-center bg-paper-raised border border-line rounded-xl p-1 gap-1">
              <button
                type="button"
                onClick={() => setViewMode("steps")}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === "steps"
                    ? "bg-accent text-white shadow-xs"
                    : "text-ink-soft hover:text-ink"
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Por pasos</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("all")}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === "all"
                    ? "bg-accent text-white shadow-xs"
                    : "text-ink-soft hover:text-ink"
                }`}
              >
                <LayoutList className="w-3.5 h-3.5" />
                <span>Vista completa</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAgenteModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-accent to-indigo-600 text-white hover:opacity-90 text-xs font-semibold transition-all shadow-sm cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-200" />
              <span>Asistente IA</span>
            </button>

            {lastSavedLocal && (
              <span className="text-[11px] px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 flex items-center gap-1.5 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Borrador ({lastSavedLocal})
              </span>
            )}
            {hasRestoredDraft && (
              <button
                type="button"
                onClick={descartarBorradorLocal}
                className="text-[11px] px-2.5 py-1 rounded-full border border-danger/30 text-danger hover:bg-danger/10 transition-colors flex items-center gap-1 cursor-pointer"
                title="Descartar borrador local y reiniciar campos"
              >
                <RotateCcw className="w-3 h-3" /> Descartar
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Stepper interactivo */}
        {viewMode === "steps" && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[
              { step: 1 as const, title: "Identidad", desc: "Tipo, título y resumen" },
              { step: 2 as const, title: "Participación", desc: "Modalidad, cupos y fechas" },
              { step: 3 as const, title: "Multimedia y Bases", desc: "Portada y PDF oficial" },
              { step: 4 as const, title: "Docentes y Publicar", desc: "Encargados y revisión" },
            ].map((item) => {
              const active = currentStep === item.step;
              const done = currentStep > item.step;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setCurrentStep(item.step)}
                  className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? "bg-accent/10 border-accent shadow-xs ring-2 ring-accent/20"
                      : "bg-paper-raised border-line hover:border-ink-faint"
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 border ${
                      active || done
                        ? "bg-accent text-white border-accent"
                        : "bg-paper-sunken text-ink-soft border-line"
                    }`}
                  >
                    {done ? <Check className="w-3.5 h-3.5" /> : item.step}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-ink truncate">{item.title}</span>
                    <span className="block text-[11px] text-ink-faint truncate">{item.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Layout de 2 columnas: Formulario a la izquierda, Previsualización sticky a la derecha */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          {/* Formulario (7 columnas) */}
          <div className="lg:col-span-7 space-y-5">
            {/* PASO 1: IDENTIDAD */}
            {(viewMode === "all" || currentStep === 1) && (
              <div className="bg-paper-raised border border-line rounded-2xl p-6 shadow-sm space-y-5">
                <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-line-soft">
                  <div>
                    <h2 className="text-base font-bold text-ink">1. Identidad de la actividad</h2>
                    <p className="text-xs text-ink-soft mt-0.5">
                      Define el tipo de evento y cómo aparecerá en el portal público.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-accent/15 text-accent shrink-0">
                    Paso 1 de 4
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-2">
                    Tipo de actividad <span className="text-danger">*</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      { key: "FERIA", label: "Feria", sub: "Exposición", Icon: Presentation },
                      { key: "HACKATHON", label: "Hackathon", sub: "Reto intensivo", Icon: Code2 },
                      { key: "CONCURSO", label: "Concurso", sub: "Competencia", Icon: Trophy },
                      { key: "INVESTIGACION", label: "Investigación", sub: "Artículos", Icon: Microscope },
                    ].map(({ key, label, sub, Icon }) => {
                      const active = tipo === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setTipo(key as any);
                            setModalidadInscripcion(key === "FERIA" ? "GRUPAL" : "INDIVIDUAL");
                          }}
                          className={`p-3 rounded-xl border text-center transition-all cursor-pointer ${
                            active
                              ? "bg-accent/10 border-accent text-ink ring-2 ring-accent/20"
                              : "bg-paper border-line text-ink-soft hover:border-ink-faint"
                          }`}
                        >
                          <Icon className={`w-5 h-5 mx-auto mb-1.5 ${active ? "text-accent" : "text-ink-soft"}`} />
                          <span className="block text-xs font-bold text-ink">{label}</span>
                          <span className="block text-[10px] text-ink-faint mt-0.5">{sub}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <section className="rounded-xl border border-line bg-paper p-4">
                  <h2 className="text-sm font-bold text-ink">Plantillas de tareas <span className="text-danger">*</span></h2>
                  <p className="mt-1 mb-3 text-xs text-ink-soft">Selecciona las plantillas cuyos módulos y tareas se copiarán a esta convocatoria.</p>
                  {plantillas.length === 0 ? <p className="text-sm text-ink-soft">No hay plantillas disponibles.</p> : (
                    <div className="grid gap-2 sm:grid-cols-2">{plantillas.map((plantilla) => {
                      const id = plantilla.id!;
                      const seleccionada = plantillaIds.includes(id);
                      return <label key={id} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${seleccionada ? "border-accent bg-accent/5" : "border-line"}`}>
                        <input type="checkbox" checked={seleccionada} onChange={() => setPlantillaIds((actuales) => seleccionada ? actuales.filter((x) => x !== id) : [...actuales, id])} />
                        <span><span className="block text-sm font-semibold">{plantilla.titulo}</span><span className="text-xs text-ink-soft">{plantilla.actividades.length} tareas</span></span>
                      </label>;
                    })}</div>
                  )}
                </section>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-ink">
                      Título del evento <span className="text-danger">*</span>
                    </label>
                    <span className="text-[11px] text-ink-faint">{titulo.length} / 120</span>
                  </div>
                  <input
                    type="text"
                    maxLength={120}
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    placeholder="Ej. Feria de Innovación Tecnológica 2026"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-paper text-ink text-sm focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Descripción detallada
                  </label>
                  <textarea
                    rows={4}
                    value={descripcion}
                    onChange={(e) => setDescripcion(e.target.value)}
                    placeholder="Describe el objetivo, temática y alcance de la actividad..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-paper text-ink text-sm focus:outline-none focus:ring-2 focus:ring-accent resize-y"
                  />
                </div>

                {viewMode === "steps" && (
                  <div className="pt-4 border-t border-line-soft flex items-center justify-between">
                    <span className="text-[11px] text-ink-faint">Los campos con * son obligatorios</span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-dark text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      Siguiente: Participación <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* PASO 2: PARTICIPACIÓN, FECHAS Y REQUISITOS */}
            {(viewMode === "all" || currentStep === 2) && (
              <div className="bg-paper-raised border border-line rounded-2xl p-6 shadow-sm space-y-5">
                <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-line-soft">
                  <div>
                    <h2 className="text-base font-bold text-ink">2. Participación, fechas y requisitos</h2>
                    <p className="text-xs text-ink-soft mt-0.5">
                      Configura cómo se inscriben los estudiantes, límites de equipo y cierre.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-accent/15 text-accent shrink-0">
                    Paso 2 de 4
                  </span>
                </div>

                <div className="space-y-3">
                  <label className="block text-xs font-semibold text-ink">Modalidad de inscripción</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setModalidadInscripcion("INDIVIDUAL")}
                      className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                        modalidadInscripcion === "INDIVIDUAL"
                          ? "bg-accent/10 border-accent ring-2 ring-accent/20"
                          : "bg-paper border-line hover:border-ink-faint"
                      }`}
                    >
                      <User className={`w-4 h-4 mt-0.5 shrink-0 ${modalidadInscripcion === "INDIVIDUAL" ? "text-accent" : "text-ink-soft"}`} />
                      <div>
                        <span className="block text-xs font-bold text-ink">Individual</span>
                        <span className="block text-[11px] text-ink-soft mt-0.5">
                          Cada estudiante se postula por separado.
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setModalidadInscripcion("GRUPAL")}
                      className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                        modalidadInscripcion === "GRUPAL"
                          ? "bg-accent/10 border-accent ring-2 ring-accent/20"
                          : "bg-paper border-line hover:border-ink-faint"
                      }`}
                    >
                      <Users className={`w-4 h-4 mt-0.5 shrink-0 ${modalidadInscripcion === "GRUPAL" ? "text-accent" : "text-ink-soft"}`} />
                      <div>
                        <span className="block text-xs font-bold text-ink">Grupal (Equipos)</span>
                        <span className="block text-[11px] text-ink-soft mt-0.5">
                          Un responsable registra al equipo (G001, G002...).
                        </span>
                      </div>
                    </button>
                  </div>

                  {modalidadInscripcion === "GRUPAL" && (
                    <div className="p-4 rounded-xl bg-paper border border-dashed border-line space-y-2">
                      <label className="block text-xs font-semibold text-ink">
                        {tipo === "FERIA" ? "Integrantes por proyecto" : "Integrantes por equipo"}
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="text-[11px] text-ink-faint mb-1">Mínimo</div>
                          <input
                            type="number"
                            min={2}
                            max={50}
                            value={cuposMinEquipo}
                            onChange={(e) => setCuposMinEquipo(Number(e.target.value) || 1)}
                            className="w-full px-3 py-2 rounded-lg border border-line bg-paper-sunken text-ink text-xs focus:outline-none focus:ring-2 focus:ring-accent"
                          />
                        </div>
                        <div>
                          <div className="text-[11px] text-ink-faint mb-1">Máximo</div>
                          <input
                            type="number"
                            min={2}
                            max={50}
                            value={cuposMaxEquipo}
                            onChange={(e) => setCuposMaxEquipo(Number(e.target.value) || 1)}
                            className="w-full px-3 py-2 rounded-lg border border-line bg-paper-sunken text-ink text-xs focus:outline-none focus:ring-2 focus:ring-accent"
                          />
                        </div>
                      </div>
                      <div className={`text-[11px] font-medium ${cuposMinEquipo < 2 || cuposMaxEquipo < cuposMinEquipo || cuposMaxEquipo > 50 ? "text-danger" : "text-accent"}`}>
                        {cuposMinEquipo < 2 || cuposMaxEquipo < cuposMinEquipo || cuposMaxEquipo > 50
                          ? "Ingresa un rango válido entre 2 y 50 integrantes"
                          : cuposMinEquipo === cuposMaxEquipo
                          ? `Hasta ${cuposMaxEquipo} integrantes`
                          : `De ${cuposMinEquipo} a ${cuposMaxEquipo} integrantes`}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Cierre de inscripción
                  </label>
                  <input
                    type="date"
                    value={fechaFinInscripcion}
                    onChange={(e) => setFechaFinInscripcion(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-paper text-ink text-sm focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[
                      { label: "+7 días", days: 7 },
                      { label: "+15 días", days: 15 },
                      { label: "+1 mes", days: 30 },
                    ].map((opt) => (
                      <button
                        key={opt.days}
                        type="button"
                        onClick={() => applyQuickCloseDays(opt.days)}
                        className="px-2.5 py-1 rounded-full border border-line bg-paper hover:border-accent hover:text-accent text-[11px] font-medium text-ink-soft transition-colors cursor-pointer"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-ink">Requisitos de inscripción</label>
                    <span className="text-[11px] text-ink-faint">{requisitos.length} agregado(s)</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Escribe un requisito y presiona agregar..."
                      value={newReq}
                      onChange={(e) => setNewReq(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addRequisito();
                        }
                      }}
                      className="flex-1 px-3.5 py-2 rounded-xl border border-line bg-paper text-ink text-xs focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                    <button
                      type="button"
                      onClick={() => addRequisito()}
                      className="px-3.5 py-2 rounded-xl bg-paper border border-line text-xs font-semibold text-ink hover:border-accent flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Agregar
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[
                      "Estudiante regular FICCT",
                      "Prototipo funcional o repositorio Git",
                      "Documento resumen en PDF",
                    ].map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => applyQuickRequisito(sug)}
                        className="px-2.5 py-1 rounded-full border border-line bg-paper hover:border-accent hover:text-accent text-[11px] font-medium text-ink-soft transition-colors cursor-pointer"
                      >
                        + {sug}
                      </button>
                    ))}
                  </div>
                  {requisitos.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-3">
                      {requisitos.map((req, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-paper-sunken border border-line text-xs text-ink"
                        >
                          <span>{req}</span>
                          <button
                            type="button"
                            onClick={() => removeRequisito(idx)}
                            className="text-ink-faint hover:text-red-500 transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {viewMode === "steps" && (
                  <div className="pt-4 border-t border-line-soft flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      className="px-3.5 py-2 rounded-xl border border-line bg-paper text-xs font-semibold text-ink-soft hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" /> Anterior
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(3)}
                      className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-dark text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      Siguiente: Multimedia <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* PASO 3: PORTADA Y DOCUMENTO DE BASES */}
            {(viewMode === "all" || currentStep === 3) && (
              <div className="bg-paper-raised border border-line rounded-2xl p-6 shadow-sm space-y-5">
                <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-line-soft">
                  <div>
                    <h2 className="text-base font-bold text-ink">3. Portada y documento de bases</h2>
                    <p className="text-xs text-ink-soft mt-0.5">
                      Sube la imagen de portada y las bases oficiales de la convocatoria.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-accent/15 text-accent shrink-0">
                    Paso 3 de 4
                  </span>
                </div>

                {/* Fotografía de portada */}
                <div className="p-4 bg-paper rounded-xl border border-line space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-ink uppercase tracking-wider">
                        Fotografía de Portada
                      </label>
                      <p className="text-[11px] text-ink-faint">
                        Se guarda localmente y se sincroniza al guardar o publicar.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 bg-paper-sunken p-0.5 rounded-lg border border-line-soft shrink-0">
                      <button
                        type="button"
                        onClick={() => setImageMode("LOCAL")}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all cursor-pointer ${
                          imageMode === "LOCAL"
                            ? "bg-accent text-white shadow-xs"
                            : "text-ink-soft hover:text-ink"
                        }`}
                      >
                        Foto local
                      </button>
                      <button
                        type="button"
                        onClick={() => setImageMode("URL")}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all cursor-pointer ${
                          imageMode === "URL"
                            ? "bg-accent text-white shadow-xs"
                            : "text-ink-soft hover:text-ink"
                        }`}
                      >
                        Enlace URL
                      </button>
                    </div>
                  </div>

                  {imageMode === "LOCAL" ? (
                    <div>
                      <input
                        type="file"
                        ref={fileInputRef}
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleLocalImageSelect}
                        className="hidden"
                      />

                      {imagenPortada ? (
                        <div className="relative rounded-xl overflow-hidden border border-line bg-paper-sunken">
                          <div className="h-48 w-full relative">
                            <img
                              src={getMediaUrl(imagenPortada)}
                              alt="Previsualización de portada"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="p-3 bg-paper border-t border-line flex items-center justify-between">
                            <div className="flex items-center gap-2 overflow-hidden text-xs text-ink-soft">
                              <ImageIcon className="w-4 h-4 text-accent flex-shrink-0" />
                              <span className="truncate max-w-[220px] font-medium text-ink">
                                {imagenNombre || "Foto de portada seleccionada"}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="px-2.5 py-1 text-xs font-medium rounded-lg border border-line bg-paper hover:bg-paper-raised text-ink transition-colors flex items-center gap-1 cursor-pointer"
                              >
                                <ImageIcon className="w-3.5 h-3.5" /> Cambiar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setImagenPortada("");
                                  setImagenNombre("");
                                }}
                                className="px-2.5 py-1 text-xs font-medium rounded-lg border border-danger/30 text-danger hover:bg-danger/10 transition-colors flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Quitar
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div
                          onClick={() => fileInputRef.current?.click()}
                          className="border-2 border-dashed border-line hover:border-accent rounded-xl p-7 text-center cursor-pointer transition-colors bg-paper-sunken/50 hover:bg-accent/5"
                        >
                          <UploadCloud className="w-8 h-8 text-accent mx-auto mb-2" />
                          <p className="text-xs font-semibold text-ink">
                            Haz clic aquí para seleccionar una foto de portada
                          </p>
                          <p className="text-[11px] text-ink-faint mt-1">
                            Formatos soportados: JPG, PNG, WEBP o GIF
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <input
                        type="url"
                        value={imagenPortada}
                        onChange={(e) => setImagenPortada(e.target.value)}
                        placeholder="https://images.unsplash.com/... o pega el enlace web"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-paper-sunken text-ink text-sm focus:outline-none focus:ring-2 focus:ring-accent"
                      />
                      {imagenPortada && (
                        <div className="rounded-xl overflow-hidden border border-line max-h-48 relative">
                          <img
                            src={getMediaUrl(imagenPortada)}
                            alt="Previsualización URL"
                            className="w-full h-44 object-cover"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = "none";
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Archivo con información del evento (Dropzone unificado) */}
                <div className="p-4 bg-paper rounded-xl border border-line space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-ink uppercase tracking-wider">
                      Bases / Información del evento (opcional)
                    </label>
                    <span className="text-[11px] text-ink-faint">PDF, DOC o DOCX</span>
                  </div>
                  <input
                    key={archivoInformacion?.name ?? "sin-archivo"}
                    ref={basesInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={(e) => setArchivoInformacion(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                  {archivoInformacion ? (
                    <div className="p-3 rounded-xl border border-line bg-paper-sunken flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-accent shrink-0" />
                        <span className="text-xs font-semibold text-ink truncate">
                          {archivoInformacion.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setArchivoInformacion(null)}
                        className="px-2.5 py-1 rounded-lg border border-danger/30 text-danger hover:bg-danger/10 text-xs font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Quitar
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => basesInputRef.current?.click()}
                      className="border-2 border-dashed border-line hover:border-accent rounded-xl p-6 text-center cursor-pointer transition-colors bg-paper-sunken/50 hover:bg-accent/5"
                    >
                      <FileText className="w-7 h-7 text-accent mx-auto mb-1.5" />
                      <p className="text-xs font-semibold text-ink">
                        Adjuntar archivo oficial de bases o indicaciones
                      </p>
                      <p className="text-[11px] text-ink-faint mt-0.5">
                        Los postulantes podrán descargarlo antes de inscribirse
                      </p>
                    </div>
                  )}
                </div>

                {viewMode === "steps" && (
                  <div className="pt-4 border-t border-line-soft flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="px-3.5 py-2 rounded-xl border border-line bg-paper text-xs font-semibold text-ink-soft hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" /> Anterior
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(4)}
                      className="px-4 py-2 rounded-xl bg-accent hover:bg-accent-dark text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      Siguiente: Docentes <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* PASO 4: DOCENTES ENCARGADOS Y PUBLICACIÓN */}
            {(viewMode === "all" || currentStep === 4) && (
              <div className="bg-paper-raised border border-line rounded-2xl p-6 shadow-sm space-y-5">
                <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-line-soft">
                  <div>
                    <h2 className="text-base font-bold text-ink">4. Docentes encargados y publicación</h2>
                    <p className="text-xs text-ink-soft mt-0.5">
                      Selecciona los <b>docentes guías</b>. Los jurados se añaden luego desde el aula.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-accent/15 text-accent shrink-0">
                    Paso 4 de 4
                  </span>
                </div>

                <div className="p-4 bg-paper rounded-xl border border-line space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-accent" />
                      <span className="text-xs font-semibold text-ink">Docentes Encargados</span>
                    </div>
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-accent/15 text-accent font-semibold">
                      {selectedDocenteIds.length} asignado(s)
                    </span>
                  </div>

                  {selectedDocentesObj.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {selectedDocentesObj.map((doc) => (
                        <span
                          key={doc.id}
                          className="inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1 rounded-full bg-accent/15 border border-accent/35 text-accent text-xs font-medium"
                        >
                          <span>{doc.nombre} {doc.apellido}</span>
                          <button
                            type="button"
                            onClick={() => handleToggleDocente(doc.id)}
                            className="w-4 h-4 rounded-full hover:bg-red-500 hover:text-white transition-colors flex items-center justify-center text-ink-soft cursor-pointer"
                            title="Quitar de la lista"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
                    <input
                      type="text"
                      placeholder="Buscar docente por nombre o correo (ej: Rolando, rmartinez@uagrm.edu.bo)..."
                      value={searchDocente}
                      onChange={(e) => setSearchDocente(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 text-xs rounded-xl bg-paper-sunken border border-line-soft text-ink focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div className="max-h-48 overflow-y-auto border border-line-soft rounded-xl divide-y divide-line-soft bg-paper-sunken/30">
                    {loadingEncargados ? (
                      <div className="p-3 text-center text-xs text-ink-faint">Cargando docentes disponibles...</div>
                    ) : filteredDocentes.length === 0 ? (
                      <div className="p-4 text-center text-xs text-ink-soft">
                        No se encontró ningún docente con &quot;{searchDocente}&quot;.
                      </div>
                    ) : (
                      filteredDocentes.map((doc) => {
                        const isSelected = selectedDocenteIds.includes(doc.id);
                        return (
                          <div
                            key={doc.id}
                            onClick={() => handleToggleDocente(doc.id)}
                            className={`p-2.5 flex items-center justify-between cursor-pointer transition-colors text-xs ${
                              isSelected ? "bg-accent/10 hover:bg-accent/15" : "hover:bg-paper-sunken"
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-full bg-accent/20 text-accent font-bold flex items-center justify-center text-[11px]">
                                {doc.nombre.charAt(0)}{doc.apellido ? doc.apellido.charAt(0) : ""}
                              </div>
                              <div>
                                <span className="font-semibold text-ink block">{doc.nombre} {doc.apellido}</span>
                                <span className="text-[10px] text-ink-faint">{doc.email}</span>
                              </div>
                            </div>
                            <div className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-all ${
                              isSelected
                                ? "bg-accent text-white"
                                : "bg-paper border border-line text-ink-soft hover:border-accent hover:text-accent"
                            }`}>
                              {isSelected ? (
                                <>
                                  <Check className="w-3 h-3" /> Asignado
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3 h-3" /> Agregar
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="pt-4 border-t border-line-soft flex flex-wrap items-center justify-between gap-3">
                  {viewMode === "steps" && (
                    <button
                      type="button"
                      onClick={() => setCurrentStep(3)}
                      className="px-3.5 py-2 rounded-xl border border-line bg-paper text-xs font-semibold text-ink-soft hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" /> Anterior
                    </button>
                  )}

                  <div className="flex items-center gap-2.5 ml-auto">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleSubmit("BORRADOR")}
                      className="px-4 py-2.5 rounded-xl border border-line bg-paper text-ink-soft hover:text-ink text-xs font-semibold hover:bg-paper-sunken transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {loading ? "Guardando..." : "Guardar borrador"}
                    </button>

                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleSubmit("PUBLICADA")}
                      className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-dark text-white text-xs font-semibold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {loading ? "Publicando..." : "Publicar convocatoria"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Previsualización en Tiempo Real + Checklist (5 columnas - STICKY) */}
          <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-4">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-ink-faint tracking-wider uppercase">
                  Previsualización en vivo
                </span>
                <span className="text-[11px] text-accent font-medium flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  Así se verá en el portal
                </span>
              </div>

              <div className="bg-paper-raised border border-line rounded-2xl overflow-hidden shadow-sm">
                <div className="h-36 bg-accent/10 border-b border-line flex items-center justify-center relative overflow-hidden">
                  {imagenPortada ? (
                    <img
                      src={getMediaUrl(imagenPortada)}
                      alt="Portada"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="text-center text-accent font-serif text-sm">
                      <UploadCloud className="w-6 h-6 mx-auto mb-1 opacity-75" />
                      Portada Institucional FICCT
                    </div>
                  )}
                  <div className="absolute top-3 left-3">
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-paper/90 text-accent border border-accent/25 shadow-sm backdrop-blur-sm">
                      {tipoLabelMap[tipo]}
                    </span>
                  </div>
                </div>

                <div className="p-5 space-y-3">
                  <h3 className="font-serif text-lg font-normal text-ink leading-snug">
                    {titulo || "Título de la convocatoria"}
                  </h3>

                  <p className="text-xs text-ink-soft line-clamp-3 leading-relaxed">
                    {descripcion || "La descripción aparecerá aquí tal como la redactes..."}
                  </p>

                  {selectedDocentesObj.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-paper-sunken border border-line-soft space-y-1.5 text-[11px]">
                      <div className="flex items-center gap-1.5 text-accent">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          <b>Docente(s):</b> {selectedDocentesObj.map((d) => `${d.nombre} ${d.apellido}`).join(", ")}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="pt-3 border-t border-line-soft flex items-center justify-between text-xs text-ink-faint">
                    {modalidadInscripcion === "GRUPAL" ? (
                      <span className="flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-accent" />
                        {cuposMinEquipo === cuposMaxEquipo
                          ? `Hasta ${cuposMaxEquipo} integrantes`
                          : `${cuposMinEquipo} a ${cuposMaxEquipo} integrantes`}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1">
                        <User className="w-3.5 h-3.5 text-accent" />
                        Inscripción individual
                      </span>
                    )}

                    <span className="flex items-center gap-1 font-medium text-ink-soft">
                      <Calendar className="w-3.5 h-3.5 text-seal" />
                      Cierra{" "}
                      {fechaFinInscripcion
                        ? new Date(fechaFinInscripcion).toLocaleDateString("es-BO", {
                            day: "numeric",
                            month: "short",
                          })
                        : "Pronto"}
                    </span>
                  </div>

                  {requisitos.length > 0 && (
                    <div className="pt-2 flex flex-wrap gap-1">
                      {requisitos.map((r, i) => (
                        <span
                          key={i}
                          className="text-[10px] bg-paper border border-line-soft px-2 py-0.5 rounded text-ink-soft"
                        >
                          {r}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Estado de configuración */}
            <div className="bg-paper-raised border border-line rounded-2xl p-4 shadow-sm space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-ink">
                <span>Estado de configuración</span>
                <span className="text-accent">{completedChecksCount} / 4 listo</span>
              </div>
              <div className="space-y-1.5">
                {configChecks.map((item) => (
                  <div key={item.label} className="flex items-center gap-2 text-xs text-ink-soft">
                    {item.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-accent shrink-0" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 text-ink-faint shrink-0" />
                    )}
                    <span className={item.ok ? "text-ink font-medium" : "text-ink-faint"}>
                      {item.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Modal de Asistente IA */}
        <AgenteConvocatoriaModal
          isOpen={agenteModalOpen}
          onClose={() => setAgenteModalOpen(false)}
          estadoFormulario={{
            tipo,
            modalidadInscripcion,
            titulo,
            descripcion,
            fechaFinInscripcion,
            cuposMinEquipo,
            cuposMaxEquipo,
            requisitos,
            selectedDocenteIds,
          }}
          onAplicarBorrador={(b) => {
            if (b.tipo) setTipo(b.tipo);
            if (b.modalidadInscripcion) setModalidadInscripcion(b.modalidadInscripcion);
            if (b.titulo) setTitulo(b.titulo);
            if (b.descripcion) setDescripcion(b.descripcion);
            if (b.fechaFinInscripcion) setFechaFinInscripcion(b.fechaFinInscripcion);
            if (b.cuposMinEquipo !== undefined) setCuposMinEquipo(b.cuposMinEquipo);
            if (b.cuposMaxEquipo !== undefined) setCuposMaxEquipo(b.cuposMaxEquipo);
            if (b.requisitos && Array.isArray(b.requisitos)) setRequisitos(b.requisitos);
            if (b.selectedDocenteIds && Array.isArray(b.selectedDocenteIds)) {
              setSelectedDocenteIds(b.selectedDocenteIds);
            }
          }}
        />
      </div>
    </DashboardLayout>
  );
}
