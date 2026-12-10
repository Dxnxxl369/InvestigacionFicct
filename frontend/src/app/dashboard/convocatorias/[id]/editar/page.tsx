"use client";

import React, { useEffect, useState, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import DashboardLayout from "@/components/DashboardLayout";
import AgenteConvocatoriaModal from "@/components/moodle/modals/AgenteConvocatoriaModal";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { api, ConvocatoriaRequest, UserDTO, getMediaUrl } from "@/lib/api";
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

// Normalizador para búsqueda insensible a acentos
function normalizeText(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

// Convertir base64 dataURL a File para subir al guardar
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

export default function EditarConvocatoriaPage() {
  const router = useRouter();
  const params = useParams();
  const convId = Number(params?.id);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const basesInputRef = useRef<HTMLInputElement>(null);
  const draftKey = `ficct_convocatoria_edit_${convId}_draft`;

  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [viewMode, setViewMode] = useState<"steps" | "all">("steps");

  const { user, canEditModule } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tipo, setTipo] = useState<"FERIA" | "HACKATHON" | "CONCURSO" | "INVESTIGACION">("FERIA");
  const [modalidadInscripcion, setModalidadInscripcion] = useState<"INDIVIDUAL" | "GRUPAL">("GRUPAL");
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");

  // Imagen Portada (Local vs URL)
  const [imageMode, setImageMode] = useState<"LOCAL" | "URL">("LOCAL");
  const [imagenPortada, setImagenPortada] = useState("");
  const [imagenNombre, setImagenNombre] = useState<string>("");
  const [archivoInformacion, setArchivoInformacion] = useState<File | null>(null);
  const [archivoInformacionUrl, setArchivoInformacionUrl] = useState("");
  const [archivoInformacionNombre, setArchivoInformacionNombre] = useState("");

  const [fechaCierre, setFechaCierre] = useState("");
  const [cuposMinEquipo, setCuposMinEquipo] = useState(2);
  const [cuposMaxEquipo, setCuposMaxEquipo] = useState(4);
  const [requisitos, setRequisitos] = useState<string[]>([]);
  const [newReq, setNewReq] = useState("");
  const [estadoActual, setEstadoActual] = useState<string>("BORRADOR");
  const [estadoOriginal, setEstadoOriginal] = useState<string>("BORRADOR");

  // Asignación de docentes encargados
  const [availableDocentes, setAvailableDocentes] = useState<UserDTO[]>([]);
  const [selectedDocenteIds, setSelectedDocenteIds] = useState<number[]>([]);
  const [originalDocenteIds, setOriginalDocenteIds] = useState<number[]>([]);
  const [searchDocente, setSearchDocente] = useState("");
  const [loadingEncargados, setLoadingEncargados] = useState(true);

  // LocalStorage State
  const [lastSavedLocal, setLastSavedLocal] = useState<string | null>(null);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const [agenteModalOpen, setAgenteModalOpen] = useState(false);

  useEffect(() => {
    if (!convId) return;

    const fetchData = async () => {
      try {
        setLoading(true);
        const [data, encargados, parts] = await Promise.all([
          api.getConvocatoriaById(convId),
          api.getEncargadosDisponibles().catch(() => ({ docentes: [], jurados: [] })),
          api.getParticipantesConvocatoria(convId).catch(() => []),
        ]);

        setTitulo(data.titulo);
        setDescripcion(data.descripcion);
        setTipo(data.tipo);
        setModalidadInscripcion(data.modalidadInscripcion || (data.tipo === "FERIA" ? "GRUPAL" : "INDIVIDUAL"));
        setImagenPortada(data.imagenPortada || "");
        setArchivoInformacionUrl(data.archivoInformacionUrl || "");
        setArchivoInformacionNombre(data.archivoInformacionNombre || "");
        if (
          data.imagenPortada &&
          (data.imagenPortada.startsWith("http://") || data.imagenPortada.startsWith("https://")) &&
          !data.imagenPortada.includes("/api/uploads/")
        ) {
          setImageMode("URL");
        } else {
          setImageMode("LOCAL");
        }
        setFechaCierre(data.fechaCierre || "");
        setEstadoActual(data.estado);
        setEstadoOriginal(data.estado);

        // Extraer docentes existentes de ambas fuentes
        const existingDocs = data.docenteIds && data.docenteIds.length > 0
          ? data.docenteIds
          : parts.filter((p) => p.rol === "DOCENTE").map((p) => p.usuarioId);

        setSelectedDocenteIds(existingDocs);
        setOriginalDocenteIds(existingDocs);

        setAvailableDocentes(encargados.docentes || []);

        if (data.tamanoEquipo) {
          const nums = data.tamanoEquipo.match(/\d+/g);
          if (nums && nums.length >= 2) {
            setCuposMinEquipo(Number(nums[0]));
            setCuposMaxEquipo(Number(nums[1]));
          } else if (nums && nums.length === 1) {
            const val = Number(nums[0]);
            if (data.tamanoEquipo.toLowerCase().includes("hasta")) {
              setCuposMinEquipo(2);
              setCuposMaxEquipo(val);
            } else {
              setCuposMinEquipo(val);
              setCuposMaxEquipo(val);
            }
          }
        }

        if (data.requisitos && data.requisitos.length > 0) {
          setRequisitos(data.requisitos.map((r) => r.descripcion));
        }

        // Siempre priorizar la información oficial almacenada en la base de datos al abrir Editar
        try {
          localStorage.removeItem(draftKey);
          setHasRestoredDraft(false);
        } catch {
          // ignorar error lectura
        }
      } catch (err: any) {
        setError(err.message || "Error al cargar la convocatoria.");
      } finally {
        setLoading(false);
        setLoadingEncargados(false);
      }
    };

    fetchData();
  }, [convId, draftKey]);

  // Auto-guardar en LocalStorage cada cambio (sin saturar la base de datos)
  useEffect(() => {
    if (loading || typeof window === "undefined" || !titulo) return;
    const now = new Date().toLocaleTimeString("es-BO", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const draftData = {
      titulo,
      descripcion,
      tipo,
      modalidadInscripcion,
      fechaCierre,
      cuposMinEquipo,
      cuposMaxEquipo,
      requisitos,
      selectedDocenteIds,
      imagenPortada,
      imagenNombre,
      imageMode,
      savedAt: now,
    };
    try {
      localStorage.setItem(draftKey, JSON.stringify(draftData));
      setLastSavedLocal(now);
    } catch (e) {
      console.warn("No se pudo guardar borrador local:", e);
    }
  }, [
    loading,
    titulo,
    descripcion,
    tipo,
    modalidadInscripcion,
    fechaCierre,
    cuposMinEquipo,
    cuposMaxEquipo,
    requisitos,
    selectedDocenteIds,
    imagenPortada,
    imagenNombre,
    imageMode,
    draftKey,
  ]);

  const descartarBorradorLocal = () => {
    if (confirm("¿Descartar el borrador local y recargar los datos originales del servidor?")) {
      localStorage.removeItem(draftKey);
      setHasRestoredDraft(false);
      setLastSavedLocal(null);
      window.location.reload();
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

  // Manejo de imagen local en memoria (Base64) - NO satura la base de datos hasta confirmar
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

  // Toggle docente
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
    setFechaCierre(`${yyyy}-${mm}-${dd}`);
  };

  const applyQuickRequisito = (texto: string) => {
    setRequisitos((prev) => (prev.includes(texto) ? prev : [...prev, texto]));
  };

  const computedTamanoEquipo =
    cuposMinEquipo === cuposMaxEquipo
      ? `Hasta ${cuposMaxEquipo} integrantes`
      : `De ${cuposMinEquipo} a ${cuposMaxEquipo} integrantes`;

  const handleSave = async (publishAfter = false) => {
    setError(null);
    if (!titulo.trim()) {
      setError("El título de la convocatoria es obligatorio.");
      return;
    }
    if (modalidadInscripcion === "GRUPAL" && (cuposMinEquipo < 2 || cuposMaxEquipo < cuposMinEquipo || cuposMaxEquipo > 50)) {
      setError("La inscripción grupal requiere entre 2 y 50 integrantes y un máximo igual o mayor que el mínimo.");
      return;
    }

    setSaving(true);
    try {
      let finalImageUrl: string | undefined = imagenPortada.trim() || undefined;
      const documento = archivoInformacion ? await api.uploadArchivo(archivoInformacion) : null;

      // Si la imagen es un Base64 local no subido aún, ahora sí la persistimos físicamente
      if (imagenPortada && imagenPortada.startsWith("data:image/")) {
        try {
          const fileToUpload = dataURLtoFile(imagenPortada, imagenNombre || `portada_${convId}.jpg`);
          const uploadRes = await api.uploadImagen(fileToUpload);
          finalImageUrl = uploadRes.url;
        } catch (uploadErr) {
          console.warn("No se pudo subir la imagen al servidor, se continuará:", uploadErr);
        }
      }

      const payload: ConvocatoriaRequest = {
        titulo: titulo.trim(),
        descripcion: descripcion.trim(),
        tipo,
        modalidadInscripcion,
        fechaCierre: fechaCierre || undefined,
        tamanoEquipo: modalidadInscripcion === "GRUPAL" ? computedTamanoEquipo : undefined,
        maxIntegrantesFeria: modalidadInscripcion === "GRUPAL" ? cuposMaxEquipo : undefined,
        imagenPortada: finalImageUrl,
        archivoInformacionUrl: documento?.relativePath ?? archivoInformacionUrl,
        archivoInformacionNombre: archivoInformacion?.name ?? archivoInformacionNombre,
        requisitos: requisitos,
        docenteIds: selectedDocenteIds,
      };

      await api.updateConvocatoria(convId, payload);

      // Sincronizar participantes agregados / removidos (compatibilidad con cualquier backend)
      const docsToAdd = selectedDocenteIds.filter((id) => !originalDocenteIds.includes(id));

      const assignPromises = [
        ...docsToAdd.map((dId) =>
          api.designarParticipante(convId, { usuarioId: dId, rol: "DOCENTE" }).catch(() => {})
        ),
      ];
      await Promise.all(assignPromises);

      const targetEstado = publishAfter ? "PUBLICADA" : estadoActual;
      if (targetEstado !== estadoOriginal && (targetEstado === "BORRADOR" || targetEstado === "PUBLICADA" || targetEstado === "FINALIZADA")) {
        await api.cambiarEstadoConvocatoria(convId, targetEstado);
      }

      // Limpiar borrador local tras éxito en base de datos
      localStorage.removeItem(draftKey);

      toast("Cambios y asignaciones guardados exitosamente en la base de datos", "success");
      router.push("/dashboard/convocatorias");
    } catch (err: any) {
      setError(err.message || "Error al actualizar la convocatoria.");
      setSaving(false);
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
            Tu rol actual no cuenta con permisos para editar convocatorias.
          </p>
        </div>
      </DashboardLayout>
    );
  }

  if (loading) {
    return (
      <DashboardLayout>
        <div className="max-w-6xl mx-auto py-20 text-center">
          <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs text-ink-soft">Cargando convocatoria y personal asignado...</p>
        </div>
      </DashboardLayout>
    );
  }

  const configChecks = [
    { label: "Título y descripción definidos", ok: titulo.trim().length >= 3 },
    { label: "Modalidad y fecha de cierre", ok: !!fechaCierre },
    { label: "Portada o bases adjuntas (opcional)", ok: !!imagenPortada || !!archivoInformacion || !!archivoInformacionUrl },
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
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="block text-xs font-semibold text-ink-faint tracking-wider uppercase">
                Edición de Convocatoria #{convId}
              </span>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                  estadoActual === "PUBLICADA"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                    : estadoActual === "BORRADOR"
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25"
                    : "bg-paper-sunken text-ink-soft border-line"
                }`}
              >
                {estadoActual}
              </span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-normal text-ink mt-0.5">
              Editar Convocatoria
            </h1>
            <p className="text-xs text-ink-soft mt-1">
              Modifica los parámetros en 4 pasos claros con previsualización en vivo siempre visible.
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
                title="Descartar borrador local y recargar del servidor"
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
              { step: 4 as const, title: "Docentes y Guardar", desc: "Encargados y revisión" },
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

        {/* Layout de 2 columnas */}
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
                      Actualiza el tipo de evento, título y descripción pública.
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
                    value={fechaCierre}
                    onChange={(e) => setFechaCierre(e.target.value)}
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
                      Actualiza la imagen de portada o el archivo oficial de bases.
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
                        Previsualización instantánea antes de guardar en la base de datos.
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
                                {imagenNombre || "Foto de portada actual"}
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

                {/* Archivo con información del evento */}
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
                  {archivoInformacion || archivoInformacionUrl ? (
                    <div className="p-3 rounded-xl border border-line bg-paper-sunken flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-accent shrink-0" />
                        {archivoInformacion ? (
                          <span className="text-xs font-semibold text-ink truncate">
                            {archivoInformacion.name}
                          </span>
                        ) : (
                          <a
                            href={getMediaUrl(archivoInformacionUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-semibold text-accent underline truncate"
                          >
                            {archivoInformacionNombre || "Ver archivo actual"}
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => basesInputRef.current?.click()}
                          className="px-2.5 py-1 rounded-lg border border-line bg-paper text-xs font-medium text-ink cursor-pointer"
                        >
                          Cambiar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setArchivoInformacion(null);
                            setArchivoInformacionUrl("");
                            setArchivoInformacionNombre("");
                          }}
                          className="px-2.5 py-1 rounded-lg border border-danger/30 text-danger hover:bg-danger/10 text-xs font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Quitar
                        </button>
                      </div>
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

            {/* PASO 4: DOCENTES ENCARGADOS Y GUARDAR */}
            {(viewMode === "all" || currentStep === 4) && (
              <div className="bg-paper-raised border border-line rounded-2xl p-6 shadow-sm space-y-5">
                <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-line-soft">
                  <div>
                    <h2 className="text-base font-bold text-ink">4. Docentes encargados y guardado</h2>
                    <p className="text-xs text-ink-soft mt-0.5">
                      Actualiza los <b>docentes guías</b> y guarda tus cambios en el sistema.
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

                {/* Estado de la convocatoria */}
                <div className="p-4 rounded-xl border border-line bg-paper-sunken/40 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-ink">Estado de la convocatoria</p>
                      <p className="text-[11px] text-ink-soft">
                        Cambia manualmente entre Borrador, Publicada o Finalizada antes de guardar.
                      </p>
                    </div>
                    <div className="inline-flex rounded-xl border border-line bg-paper p-1 gap-1">
                      {(["BORRADOR", "PUBLICADA", "FINALIZADA"] as const).map((est) => {
                        const active = estadoActual === est;
                        const label = est === "BORRADOR" ? "Borrador" : est === "PUBLICADA" ? "Publicada" : "Finalizada";
                        return (
                          <button
                            key={est}
                            type="button"
                            onClick={() => setEstadoActual(est)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              active
                                ? est === "PUBLICADA"
                                  ? "bg-emerald-600 text-white shadow-sm"
                                  : est === "FINALIZADA"
                                  ? "bg-slate-700 text-white shadow-sm"
                                  : "bg-amber-500 text-white shadow-sm"
                                : "text-ink-soft hover:text-ink hover:bg-paper-sunken"
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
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

                  <div className="flex items-center gap-2.5 ml-auto flex-wrap">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => router.back()}
                      className="px-4 py-2.5 rounded-xl border border-line bg-paper text-ink-soft hover:text-ink text-xs font-semibold hover:bg-paper-sunken transition-all disabled:opacity-50 cursor-pointer"
                    >
                      Cancelar
                    </button>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave(false)}
                      className="px-5 py-2.5 rounded-xl bg-ink text-paper hover:opacity-90 text-xs font-semibold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Save className="w-4 h-4 text-accent" />
                      {saving ? "Guardando..." : "Guardar cambios"}
                    </button>

                    {estadoActual === "BORRADOR" && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSave(true)}
                        className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-dark text-white text-xs font-semibold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Guardar y publicar
                      </button>
                    )}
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
                  Actualizado en tiempo real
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
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-accent" />
                      {computedTamanoEquipo}
                    </span>

                    <span className="flex items-center gap-1 font-medium text-ink-soft">
                      <Calendar className="w-3.5 h-3.5 text-seal" />
                      Cierra{" "}
                      {fechaCierre
                        ? new Date(fechaCierre).toLocaleDateString("es-BO", {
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

        {/* Modal de Asistente IA precargado con los datos de la convocatoria */}
        <AgenteConvocatoriaModal
          isOpen={agenteModalOpen}
          onClose={() => setAgenteModalOpen(false)}
          estadoFormulario={{
            tipo,
            modalidadInscripcion,
            titulo,
            descripcion,
            fechaFinInscripcion: fechaCierre,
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
            if (b.fechaFinInscripcion) setFechaCierre(b.fechaFinInscripcion);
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
