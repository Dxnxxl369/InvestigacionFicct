"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { useAuth } from "@/context/AuthContext";
import {
  api,
  ConfiguracionTipoPlantilla,
  PlantillaActividadDTO,
  PlantillaDTO,
  TipoConvocatoriaPlantilla,
  plantillasAPI,
} from "@/lib/api";
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  ChevronDown,
  Code2,
  Compass,
  FileText,
  FolderKanban,
  GripVertical,
  Image as ImageIcon,
  Layers3,
  LayoutGrid,
  Loader2,
  Mic,
  MicOff,
  Move,
  Plus,
  Save,
  Search,
  Send,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

const TIPOS: { id: TipoConvocatoriaPlantilla; label: string }[] = [
  { id: "FERIA", label: "Feria" },
  { id: "HACKATHON", label: "Hackathon" },
  { id: "CONCURSO", label: "Concurso" },
  { id: "INVESTIGACION", label: "Investigación" },
];

const EXTENSIONES_RAPIDAS = [".png", ".jpg", ".jpeg", ".webp", ".docx", ".pdf"];

const PRESETS_PALETA = [
  {
    key: "foto",
    titulo: "Tarea tipo Foto",
    subtitulo: "Solo imágenes (.png, .jpg, .jpeg, .webp)",
    icon: ImageIcon,
    color: "text-emerald-500 bg-emerald-500/15",
    actividad: {
      titulo: "Logo / Fotografía",
      descripcion: "",
      tiposArchivosPermitidos: ".png, .jpg, .jpeg, .webp",
      tamanoMaximoMb: 10,
      puntajeMaximo: 100,
      visibleJurados: false,
      entregaGrupal: false,
      fechaHabilitacion: null,
      fechaEntrega: null,
      fechaLimite: null,
      adjuntos: [],
      rubrica: [],
    } satisfies PlantillaActividadDTO,
  },
  {
    key: "docx",
    titulo: "Tarea Word (.docx)",
    subtitulo: "Solo documentos .docx",
    icon: FileText,
    color: "text-sky-500 bg-sky-500/15",
    actividad: {
      titulo: "Documento Word",
      descripcion: "",
      tiposArchivosPermitidos: ".docx",
      tamanoMaximoMb: 20,
      puntajeMaximo: 100,
      visibleJurados: false,
      entregaGrupal: false,
      fechaHabilitacion: null,
      fechaEntrega: null,
      fechaLimite: null,
      adjuntos: [],
      rubrica: [],
    } satisfies PlantillaActividadDTO,
  },
  {
    key: "pdf",
    titulo: "Tarea PDF (.pdf)",
    subtitulo: "Solo archivos .pdf",
    icon: BookMarked,
    color: "text-rose-500 bg-rose-500/15",
    actividad: {
      titulo: "Entrega PDF",
      descripcion: "",
      tiposArchivosPermitidos: ".pdf",
      tamanoMaximoMb: 20,
      puntajeMaximo: 100,
      visibleJurados: false,
      entregaGrupal: false,
      fechaHabilitacion: null,
      fechaEntrega: null,
      fechaLimite: null,
      adjuntos: [],
      rubrica: [],
    } satisfies PlantillaActividadDTO,
  },
  {
    key: "doc",
    titulo: "Documento Final",
    subtitulo: "Admite .pdf y .docx",
    icon: FolderKanban,
    color: "text-indigo-500 bg-indigo-500/15",
    actividad: {
      titulo: "Documento Final",
      descripcion: "",
      tiposArchivosPermitidos: ".pdf, .docx",
      tamanoMaximoMb: 30,
      puntajeMaximo: 100,
      visibleJurados: true,
      entregaGrupal: false,
      fechaHabilitacion: null,
      fechaEntrega: null,
      fechaLimite: null,
      adjuntos: [],
      rubrica: [],
    } satisfies PlantillaActividadDTO,
  },
];

interface StudioBorrador {
  draftKey: string;
  ordenBorrador: number;
  updatedAt: string;
  plantilla: PlantillaDTO;
}

const nuevaActividad = (): PlantillaActividadDTO => ({
  titulo: "",
  descripcion: "",
  tiposArchivosPermitidos: ".pdf, .docx",
  tamanoMaximoMb: 15,
  puntajeMaximo: 100,
  visibleJurados: false,
  entregaGrupal: false,
  fechaHabilitacion: null,
  fechaEntrega: null,
  fechaLimite: null,
  adjuntos: [],
  rubrica: [],
});

const nuevaPlantilla = (): PlantillaDTO => ({
  titulo: "",
  descripcion: "",
  actividades: [nuevaActividad()],
});

const campo =
  "w-full rounded-xl border border-line bg-paper-sunken px-3 py-2 text-sm text-ink outline-none focus:border-accent";

const normalizarBusqueda = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");

const parseExts = (raw?: string): string[] =>
  (raw || "")
    .split(/[,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

export default function PlantillasPage() {
  const { user, loading: authLoading, canViewModule, canEditModule } = useAuth();

  const puedeVer =
    user?.rol === "ADMIN" ||
    user?.rol === "DOCENTE" ||
    canViewModule("PLANTILLAS");
  const puedeEditar =
    user?.rol === "ADMIN" ||
    user?.rol === "DOCENTE" ||
    canEditModule("PLANTILLAS");

  const DRAFTS_STORAGE_KEY = useMemo(
    () => `ficct_plantillas_studio_borradores_${user?.id || "anon"}`,
    [user?.id]
  );

  // Modo principal: studio | borradores | normal
  const [modoVista, setModoVista] = useState<"studio" | "borradores" | "normal">("studio");

  // Datos oficiales del backend
  const [plantillas, setPlantillas] = useState<PlantillaDTO[]>([]);
  const [tipos, setTipos] = useState<ConfiguracionTipoPlantilla[]>([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  // Tarjetas temporales de sesión (aún no guardadas ni pasadas a Borrador)
  const [unsavedCards, setUnsavedCards] = useState<{ key: string; plantilla: PlantillaDTO }[]>([]);

  // Borradores locales (ordenados)
  const [borradores, setBorradores] = useState<StudioBorrador[]>([]);

  // Estados Vista Normal
  const [actual, setActual] = useState<PlantillaDTO | null>(null);
  const [moduloAbierto, setModuloAbierto] = useState(false);
  const [tareasAbiertas, setTareasAbiertas] = useState<Set<number>>(() => new Set());
  const [subiendo, setSubiendo] = useState<number | null>(null);
  const [modalTipos, setModalTipos] = useState(false);
  const [tipoActivo, setTipoActivo] = useState<TipoConvocatoriaPlantilla>("FERIA");
  const [seleccion, setSeleccion] = useState<number[]>([]);
  const [busquedaPlantilla, setBusquedaPlantilla] = useState("");

  // Estados Studio IA
  const [activeStudioRef, setActiveStudioRef] = useState<{ kind: "saved" | "draft" | "unsaved"; key: string } | null>(null);
  const [selectedTaskIndex, setSelectedTaskIndex] = useState<number | null>(null);
  const [sideTab, setSideTab] = useState<"paleta" | "inspector" | "json">("paleta");
  const [studioPrompt, setStudioPrompt] = useState("");
  const [generandoIa, setGenerandoIa] = useState(false);
  const [skeletonTargetKey, setSkeletonTargetKey] = useState<string | null>(null);
  const [editedHighlight, setEditedHighlight] = useState<{ key: string; titulo: boolean; indices: number[] } | null>(null);
  const [draggingTaskKey, setDraggingTaskKey] = useState<string | null>(null);
  const [dropSlotHover, setDropSlotHover] = useState<string | null>(null);
  const [escuchandoVoz, setEscuchandoVoz] = useState(false);
  const dragRef = useRef<
    | { kind: "preset"; actividad: PlantillaActividadDTO }
    | { kind: "move"; sourceKind: "saved" | "draft" | "unsaved"; sourceKey: string; taskIndex: number }
    | null
  >(null);

  // Panning (desplazamiento libre agarrando el lienzo)
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panOriginRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const recognitionRef = useRef<any>(null);

  const cargar = useCallback(async () => {
    try {
      setCargando(true);
      const [lista, configuracion] = await Promise.all([
        plantillasAPI.listar(),
        plantillasAPI.tipos(),
      ]);
      setPlantillas(lista);
      setTipos(configuracion);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudieron cargar las plantillas.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (puedeVer) void cargar();
  }, [puedeVer, cargar]);

  // Hidratar borradores locales
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StudioBorrador[];
        if (Array.isArray(parsed)) {
          setBorradores(parsed.sort((a, b) => a.ordenBorrador - b.ordenBorrador));
        }
      }
    } catch {}
  }, [DRAFTS_STORAGE_KEY]);

  const persistirBorradores = useCallback(
    (updater: StudioBorrador[] | ((prev: StudioBorrador[]) => StudioBorrador[])) => {
      setBorradores((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        const ordenados = [...next]
          .sort((a, b) => a.ordenBorrador - b.ordenBorrador)
          .map((b, idx) => ({ ...b, ordenBorrador: idx + 1 }));
        try {
          localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(ordenados));
        } catch {}
        return ordenados;
      });
    },
    [DRAFTS_STORAGE_KEY]
  );

  useEffect(() => {
    if (!puedeVer || typeof window === "undefined") return;
    const onConfirmed = () => {
      void cargar();
    };
    window.addEventListener("ficct:copiloto-confirmed", onConfirmed);
    return () => window.removeEventListener("ficct:copiloto-confirmed", onConfirmed);
  }, [puedeVer, cargar]);

  useEffect(() => {
    if (modalTipos) {
      setSeleccion(tipos.find((t) => t.tipo === tipoActivo)?.plantillaIds || []);
    }
  }, [modalTipos, tipoActivo, tipos]);

  useEffect(() => {
    if (typeof window === "undefined" || unsavedCards.length === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Tienes plantillas en Studio que aún no guardaste ni pasaste a Borradores.";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [unsavedCards.length]);

  // Colección combinada en el lienzo Studio: sin guardar (sesión) -> borradores -> guardadas
  const studioCards = useMemo(() => {
    const unsaved = unsavedCards.map((u) => ({
      kind: "unsaved" as const,
      key: u.key,
      ordenBorrador: null as number | null,
      plantilla: u.plantilla,
    }));
    const draftCards = borradores.map((b) => ({
      kind: "draft" as const,
      key: b.draftKey,
      ordenBorrador: b.ordenBorrador,
      plantilla: b.plantilla,
    }));
    const savedCards = plantillas.map((p) => ({
      kind: "saved" as const,
      key: `saved-${p.id}`,
      ordenBorrador: null as number | null,
      plantilla: p,
    }));
    return [...unsaved, ...draftCards, ...savedCards];
  }, [unsavedCards, borradores, plantillas]);

  const activeStudioCard = useMemo(
    () =>
      activeStudioRef
        ? studioCards.find(
            (c) => c.kind === activeStudioRef.kind && c.key === activeStudioRef.key
          ) || null
        : null,
    [studioCards, activeStudioRef]
  );

  const selectedTask: PlantillaActividadDTO | null = useMemo(() => {
    if (!activeStudioCard || selectedTaskIndex === null) return null;
    return activeStudioCard.plantilla.actividades[selectedTaskIndex] || null;
  }, [activeStudioCard, selectedTaskIndex]);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const enfocarTarjetaEnLienzo = useCallback((key: string) => {
    setTimeout(() => {
      const canvas = canvasRef.current;
      const cardEl = cardRefs.current[key];
      if (!canvas || !cardEl) return;
      const targetX = -(cardEl.offsetLeft - Math.max(24, (canvas.clientWidth - cardEl.offsetWidth) / 2));
      setPan({ x: Math.min(20, targetX), y: 0 });
    }, 60);
  }, []);

  // Mutar plantilla dentro del Studio (unsaved, draft o saved)
  const mutarPlantillaStudio = (
    kind: "saved" | "draft" | "unsaved",
    key: string,
    updater: (p: PlantillaDTO) => PlantillaDTO
  ) => {
    if (!puedeEditar) return;
    if (kind === "unsaved") {
      setUnsavedCards((prev) =>
        prev.map((u) => (u.key === key ? { ...u, plantilla: updater(u.plantilla) } : u))
      );
    } else if (kind === "draft") {
      persistirBorradores((prev) =>
        prev.map((b) =>
          b.draftKey === key
            ? {
                ...b,
                updatedAt: new Date().toISOString(),
                plantilla: updater(b.plantilla),
              }
            : b
        )
      );
    } else {
      setPlantillas((prev) =>
        prev.map((p) => (`saved-${p.id}` === key ? updater(p) : p))
      );
    }
  };

  const crearSinGuardarStudio = (tpl: PlantillaDTO, seleccionar = false): string => {
    const key = `unsaved-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    setUnsavedCards((prev) => [{ key, plantilla: tpl }, ...prev]);
    if (seleccionar) {
      setActiveStudioRef({ kind: "unsaved", key });
      setSelectedTaskIndex(tpl.actividades.length > 0 ? 0 : null);
    }
    enfocarTarjetaEnLienzo(key);
    return key;
  };

  const moverABorrador = (kind: "saved" | "unsaved", key: string) => {
    const card = studioCards.find((c) => c.kind === kind && c.key === key);
    if (!card) return;
    const draftKey = `draft-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    persistirBorradores((prev) => [
      ...prev,
      {
        draftKey,
        ordenBorrador: prev.length + 1,
        updatedAt: new Date().toISOString(),
        plantilla: structuredClone(card.plantilla),
      },
    ]);
    if (kind === "unsaved") {
      setUnsavedCards((prev) => prev.filter((u) => u.key !== key));
    }
    setActiveStudioRef({ kind: "draft", key: draftKey });
    enfocarTarjetaEnLienzo(draftKey);
    setMensaje(`"${card.plantilla.titulo || "Plantilla"}" guardada en Borradores.`);
  };

  const guardarDesdeStudioEnBd = async (kind: "saved" | "draft" | "unsaved", key: string) => {
    if (!puedeEditar) return;
    const card = studioCards.find((c) => c.kind === kind && c.key === key);
    if (!card) return;
    const tpl = card.plantilla;
    if (!tpl.titulo.trim()) {
      setError("Escribe el nombre de la plantilla antes de guardar.");
      return;
    }
    if (tpl.actividades.length === 0) {
      setError("Agrega al menos una tarea antes de guardar.");
      return;
    }
    if (tpl.actividades.some((a) => !a.titulo.trim())) {
      setError("Todas las tareas deben tener nombre.");
      return;
    }
    try {
      setGuardando(true);
      setError("");
      const guardada = tpl.id
        ? await plantillasAPI.actualizar(tpl.id, tpl)
        : await plantillasAPI.crear(tpl);
      if (kind === "draft") {
        persistirBorradores((prev) => prev.filter((b) => b.draftKey !== key));
      } else if (kind === "unsaved") {
        setUnsavedCards((prev) => prev.filter((u) => u.key !== key));
      }
      await cargar();
      setActiveStudioRef({ kind: "saved", key: `saved-${guardada.id}` });
      enfocarTarjetaEnLienzo(`saved-${guardada.id}`);
      setMensaje(`Plantilla "${guardada.titulo}" guardada correctamente.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la plantilla.");
    } finally {
      setGuardando(false);
    }
  };

  // Drag & Drop Studio
  const handleDropEnSlot = (
    targetKind: "saved" | "draft" | "unsaved",
    targetKey: string,
    insertIndex: number
  ) => {
    setDropSlotHover(null);
    setDraggingTaskKey(null);
    if (!puedeEditar || !dragRef.current) return;
    const payload = dragRef.current;
    dragRef.current = null;

    if (payload.kind === "preset") {
      const nueva = structuredClone(payload.actividad);
      mutarPlantillaStudio(targetKind, targetKey, (p) => {
        const acts = [...p.actividades];
        acts.splice(insertIndex, 0, nueva);
        return { ...p, actividades: acts };
      });
      setActiveStudioRef({ kind: targetKind, key: targetKey });
      setSelectedTaskIndex(insertIndex);
      setSideTab("inspector");
    } else if (payload.kind === "move") {
      if (payload.sourceKind === targetKind && payload.sourceKey === targetKey) {
        mutarPlantillaStudio(targetKind, targetKey, (p) => {
          const acts = [...p.actividades];
          const [movida] = acts.splice(payload.taskIndex, 1);
          const destino =
            payload.taskIndex < insertIndex ? insertIndex - 1 : insertIndex;
          acts.splice(Math.max(0, destino), 0, movida);
          return { ...p, actividades: acts };
        });
        setSelectedTaskIndex(
          payload.taskIndex < insertIndex ? insertIndex - 1 : insertIndex
        );
      }
    }
  };

  // Panning handlers del lienzo
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      (e.target as HTMLElement).closest("[data-studio-card]") ||
      (e.target as HTMLElement).closest("button") ||
      (e.target as HTMLElement).closest("input")
    ) {
      return;
    }
    setIsPanning(true);
    panOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panOriginRef.current) return;
    const dx = e.clientX - panOriginRef.current.startX;
    const dy = e.clientY - panOriginRef.current.startY;
    setPan({
      x: panOriginRef.current.origX + dx,
      y: panOriginRef.current.origY + dy,
    });
  };

  const handleCanvasPointerUp = () => {
    setIsPanning(false);
    panOriginRef.current = null;
  };

  // Voz a texto para el prompt Studio
  const toggleVozStudio = () => {
    if (typeof window === "undefined") return;
    if (escuchandoVoz && recognitionRef.current) {
      recognitionRef.current.stop();
      setEscuchandoVoz(false);
      return;
    }
    const SR =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setError("Tu navegador no soporta dictado por voz directo.");
      return;
    }
    const rec = new SR();
    rec.lang = "es-BO";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event: any) => {
      let texto = "";
      for (let i = 0; i < event.results.length; i++) {
        texto += event.results[i][0].transcript + " ";
      }
      setStudioPrompt(texto.trim());
    };
    rec.onend = () => setEscuchandoVoz(false);
    rec.onerror = () => setEscuchandoVoz(false);
    recognitionRef.current = rec;
    rec.start();
    setEscuchandoVoz(true);
  };

  // Prompt IA Studio con Skeleton Shimmer (Creación vs Edición granular)
  const ejecutarPromptStudio = async () => {
    if (!puedeEditar || !studioPrompt.trim() || generandoIa) return;
    const promptTexto = studioPrompt.trim();
    setError("");
    setMensaje("");
    setGenerandoIa(true);

    const pideCrearOtra = /\b(crea|genera|haz|arma)\s+(otra|una\s+nueva|un\s+nuevo|otro\s+m[oó]dulo|otra\s+plantilla)\b/i.test(
      promptTexto
    );
    const esEdicionDeReferencia = Boolean(activeStudioCard && !pideCrearOtra);

    let targetKind: "saved" | "draft" | "unsaved" = esEdicionDeReferencia
      ? activeStudioCard!.kind
      : "unsaved";
    let targetKey: string;

    if (esEdicionDeReferencia) {
      targetKey = activeStudioCard!.key;
      enfocarTarjetaEnLienzo(targetKey);
    } else {
      targetKey = crearSinGuardarStudio(
        { titulo: "Generando plantilla...", descripcion: "", actividades: [] },
        false
      );
      targetKind = "unsaved";
      setSkeletonTargetKey(targetKey);
    }

    try {
      const resultado = await plantillasAPI.generarStudioPrompt(
        promptTexto,
        esEdicionDeReferencia ? activeStudioCard!.plantilla : null
      );
      const actividadesLimpias: PlantillaActividadDTO[] = (resultado.actividades || []).map((a) => ({
        id: a.id,
        titulo: a.titulo || "Tarea sin nombre",
        descripcion: a.descripcion || "",
        tiposArchivosPermitidos: a.tiposArchivosPermitidos || ".pdf, .docx",
        tamanoMaximoMb: a.tamanoMaximoMb ?? 15,
        puntajeMaximo: a.puntajeMaximo ?? 100,
        visibleJurados: Boolean(a.visibleJurados),
        entregaGrupal: Boolean(a.entregaGrupal),
        fechaHabilitacion: a.fechaHabilitacion || null,
        fechaEntrega: a.fechaEntrega || null,
        fechaLimite: a.fechaLimite || null,
        adjuntos: a.adjuntos || [],
        rubrica: a.rubrica || [],
      }));

      mutarPlantillaStudio(targetKind, targetKey, (prev) => ({
        ...prev,
        titulo: resultado.titulo || prev.titulo || "Nueva Plantilla",
        descripcion: resultado.descripcion ?? prev.descripcion ?? "",
        actividades: actividadesLimpias,
      }));

      if (esEdicionDeReferencia) {
        const indices =
          Array.isArray(resultado.indicesEditados) && resultado.indicesEditados.length > 0
            ? resultado.indicesEditados
            : [];
        setEditedHighlight({
          key: targetKey,
          titulo: Boolean(resultado.tituloEditado),
          indices,
        });
        setTimeout(() => setEditedHighlight(null), 2200);
        setMensaje("Edición puntual aplicada. Pulsa 'Guardar' o 'Borrador' para conservarla.");
      } else {
        setActiveStudioRef(null);
        setSelectedTaskIndex(null);
        setMensaje("Nueva plantilla generada en el lienzo. Haz clic sobre ella para editarla, o pulsa Guardar / Borrador.");
      }

      enfocarTarjetaEnLienzo(targetKey);
      setStudioPrompt("");
    } catch (e) {
      if (!esEdicionDeReferencia) {
        setUnsavedCards((prev) => prev.filter((u) => u.key !== targetKey));
      }
      setError(e instanceof Error ? e.message : "No se pudo procesar el prompt de plantilla.");
    } finally {
      setGenerandoIa(false);
      setSkeletonTargetKey(null);
    }
  };

  // Handlers Vista Normal (conservados íntegros)
  const editar = (plantilla: PlantillaDTO) => {
    setActual(structuredClone(plantilla));
    setModuloAbierto(false);
    setTareasAbiertas(new Set());
    setMensaje("");
    setError("");
  };
  const alternarTarea = (index: number) =>
    setTareasAbiertas((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(index)) siguiente.delete(index);
      else siguiente.add(index);
      return siguiente;
    });
  const actualizarActividad = (index: number, cambios: Partial<PlantillaActividadDTO>) => {
    setActual(
      (prev) =>
        prev && {
          ...prev,
          actividades: prev.actividades.map((a, i) =>
            i === index ? { ...a, ...cambios } : a
          ),
        }
    );
  };
  const moverActividad = (index: number, desplazamiento: number) => {
    if (!actual || index + desplazamiento < 0 || index + desplazamiento >= actual.actividades.length)
      return;
    setTareasAbiertas((abiertas) => {
      const siguiente = new Set(abiertas);
      const primera = abiertas.has(index);
      const segunda = abiertas.has(index + desplazamiento);
      if (primera) siguiente.add(index + desplazamiento);
      else siguiente.delete(index + desplazamiento);
      if (segunda) siguiente.add(index);
      else siguiente.delete(index);
      return siguiente;
    });
    setActual((prev) => {
      if (!prev) return prev;
      const actividades = [...prev.actividades];
      [actividades[index], actividades[index + desplazamiento]] = [
        actividades[index + desplazamiento],
        actividades[index],
      ];
      return { ...prev, actividades };
    });
  };
  const quitarActividad = (index: number) => {
    setActual(
      (prev) =>
        prev && {
          ...prev,
          actividades: prev.actividades.filter((_, i) => i !== index),
        }
    );
    setTareasAbiertas(
      (prev) =>
        new Set(
          Array.from(prev)
            .filter((i) => i !== index)
            .map((i) => (i > index ? i - 1 : i))
        )
    );
  };
  const subirAdjunto = async (index: number, file?: File) => {
    if (!file) return;
    if ((actual?.actividades[index].adjuntos?.length || 0) >= 10) {
      setError("Máximo 10 adjuntos por tarea.");
      return;
    }
    try {
      setSubiendo(index);
      setError("");
      const subido = await api.uploadArchivo(file);
      setActual(
        (prev) =>
          prev && {
            ...prev,
            actividades: prev.actividades.map((a, i) =>
              i === index
                ? {
                    ...a,
                    adjuntos: [
                      ...(a.adjuntos || []),
                      {
                        nombre: subido.originalFilename || file.name,
                        ruta: subido.url || subido.relativePath,
                        tamanoBytes: subido.size,
                      },
                    ],
                  }
                : a
            ),
          }
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir el archivo.");
    } finally {
      setSubiendo(null);
    }
  };
  const guardar = async () => {
    if (!actual?.titulo.trim()) {
      setError("Escribe el nombre del módulo.");
      return;
    }
    if (actual.actividades.length === 0) {
      setError("Agrega al menos una tarea a la plantilla.");
      return;
    }
    if (actual.actividades.some((a) => !a.titulo.trim())) {
      setError("Todas las tareas deben tener nombre.");
      return;
    }
    if (actual.actividades.some((a) => (a.rubrica || []).some((c) => !c.nombre.trim()))) {
      setError("Todos los criterios de rúbrica deben tener nombre.");
      return;
    }
    if (
      actual.actividades.some(
        (a) =>
          (a.rubrica || []).reduce((sum, c) => sum + c.puntajeMaximo, 0) >
          (a.puntajeMaximo ?? 100)
      )
    ) {
      setError("La suma de la rúbrica supera el puntaje de la tarea.");
      return;
    }
    try {
      setGuardando(true);
      setError("");
      const guardada = actual.id
        ? await plantillasAPI.actualizar(actual.id, actual)
        : await plantillasAPI.crear(actual);
      await cargar();
      setActual(guardada);
      setMensaje("Plantilla guardada. Las convocatorias nuevas usarán esta versión.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };
  const eliminar = async (plantilla: PlantillaDTO) => {
    if (
      !plantilla.id ||
      !window.confirm(
        `¿Eliminar la plantilla “${plantilla.titulo}”? Se quitará de los tipos de convocatoria que la usan; las convocatorias existentes conservarán sus módulos.`
      )
    )
      return;
    try {
      await plantillasAPI.eliminar(plantilla.id);
      if (actual?.id === plantilla.id) setActual(null);
      await cargar();
      setMensaje("Plantilla eliminada y retirada de los tipos de convocatoria.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo eliminar.");
    }
  };
  const abrirTipos = () => {
    setTipoActivo("FERIA");
    setSeleccion(tipos.find((t) => t.tipo === "FERIA")?.plantillaIds || []);
    setBusquedaPlantilla("");
    setModalTipos(true);
    setError("");
    setMensaje("");
  };
  const elegirTipo = (tipo: TipoConvocatoriaPlantilla) => {
    setTipoActivo(tipo);
    setSeleccion(tipos.find((t) => t.tipo === tipo)?.plantillaIds || []);
    setBusquedaPlantilla("");
  };
  const disponibles = plantillas.filter(
    (p) =>
      p.id !== undefined &&
      !seleccion.includes(p.id) &&
      normalizarBusqueda(p.titulo).includes(normalizarBusqueda(busquedaPlantilla.trim()))
  );
  const disponiblesMostradas = disponibles.slice(0, 10);
  const moverAsignacion = (index: number, desplazamiento: number) => {
    if (index + desplazamiento < 0 || index + desplazamiento >= seleccion.length) return;
    const siguiente = [...seleccion];
    [siguiente[index], siguiente[index + desplazamiento]] = [
      siguiente[index + desplazamiento],
      siguiente[index],
    ];
    setSeleccion(siguiente);
  };
  const guardarTipo = async () => {
    try {
      setGuardando(true);
      setError("");
      await plantillasAPI.configurarTipo(tipoActivo, seleccion);
      setTipos(await plantillasAPI.tipos());
      setMensaje(`Plantillas de ${TIPOS.find((t) => t.id === tipoActivo)?.label} actualizadas.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la configuración.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <DashboardLayout>
      <main className="mx-auto w-full max-w-[1600px] p-4 md:p-6 text-ink">
        {/* Cabecera y selector de vista */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-accent">
              Configuración académica · Studio &amp; Gestión
            </p>
            <h1 className="mt-0.5 text-2xl md:text-3xl font-bold">Plantillas</h1>
          </div>

          {puedeVer && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-line bg-paper-raised p-1">
                <button
                  type="button"
                  onClick={() => setModoVista("studio")}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                    modoVista === "studio"
                      ? "bg-accent text-white shadow-sm"
                      : "text-ink-soft hover:text-ink"
                  }`}
                >
                  <Sparkles size={14} /> Studio IA
                </button>
                <button
                  type="button"
                  onClick={() => setModoVista("borradores")}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                    modoVista === "borradores"
                      ? "bg-amber-500 text-white shadow-sm"
                      : "text-ink-soft hover:text-ink"
                  }`}
                >
                  <BookMarked size={14} /> Borradores ({borradores.length})
                </button>
                <button
                  type="button"
                  onClick={() => setModoVista("normal")}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                    modoVista === "normal"
                      ? "bg-ink text-paper shadow-sm"
                      : "text-ink-soft hover:text-ink"
                  }`}
                >
                  <LayoutGrid size={14} /> Vista Normal
                </button>
              </div>

              {puedeEditar && (
                <>
                  {unsavedCards.length > 0 && (
                    <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-600 dark:text-amber-300">
                      {unsavedCards.length} sin guardar
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={abrirTipos}
                    className="flex items-center gap-1.5 rounded-xl border border-line bg-paper-raised px-3.5 py-2 text-xs font-semibold hover:border-accent"
                  >
                    <Settings2 size={15} /> Asignar a Convocatorias
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (modoVista === "normal") {
                        editar(nuevaPlantilla());
                      } else {
                        crearSinGuardarStudio(
                          {
                            titulo: `Nueva Plantilla ${unsavedCards.length + 1}`,
                            descripcion: "",
                            actividades: [],
                          },
                          true
                        );
                        setModoVista("studio");
                      }
                    }}
                    className="flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:opacity-90"
                  >
                    <Plus size={15} /> Nueva plantilla
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {!authLoading && !puedeVer && (
          <div className="rounded-2xl border border-line bg-paper-raised p-6 text-sm text-ink-soft">
            No tienes permisos asignados para acceder al módulo de Plantillas. Un administrador puede otorgarte acceso desde Gestión de Usuarios.
          </div>
        )}

        {puedeVer && (
          <>
            {error && (
              <div
                role="alert"
                className="mb-3 flex items-center justify-between rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-600 dark:text-red-300"
              >
                <span>{error}</span>
                <button type="button" onClick={() => setError("")}>
                  <X size={14} />
                </button>
              </div>
            )}
            {mensaje && (
              <div
                role="status"
                className="mb-3 flex items-center justify-between rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
              >
                <span>{mensaje}</span>
                <button type="button" onClick={() => setMensaje("")}>
                  <X size={14} />
                </button>
              </div>
            )}

            {/* ══════════════ MODO 1: STUDIO IA ══════════════ */}
            {modoVista === "studio" && (
              <div className="relative grid gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
                {/* Lienzo Pannable (arrastrar para desplazarse) */}
                <div
                  ref={canvasRef}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerLeave={handleCanvasPointerUp}
                  style={{
                    backgroundImage:
                      "radial-gradient(rgba(148,163,184,0.22) 1.25px, transparent 1.25px)",
                    backgroundSize: "22px 22px",
                  }}
                  className={`relative h-[74vh] min-h-[540px] overflow-hidden rounded-2xl border border-line bg-paper-sunken/70 select-none ${
                    isPanning ? "cursor-grabbing" : "cursor-grab"
                  }`}
                >
                  {/* Controles flotantes arriba del lienzo */}
                  <div className="pointer-events-none absolute left-3 right-3 top-3 z-10 flex items-center justify-between gap-2">
                    <div className="pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-white/30 bg-paper/75 px-3 py-1.5 text-[11px] font-medium text-ink-soft shadow-sm backdrop-blur-md">
                      <Move size={13} className="text-accent" />
                      Arrastra el fondo para moverte · Clic en una plantilla para usarla en el prompt
                    </div>
                    <button
                      type="button"
                      onClick={() => setPan({ x: 0, y: 0 })}
                      className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-white/30 bg-paper/80 px-2.5 py-1.5 text-[11px] font-semibold text-ink shadow-sm backdrop-blur-md hover:border-accent"
                    >
                      <Compass size={13} className="text-accent" /> Centrar ({Math.round(pan.x)},{" "}
                      {Math.round(pan.y)})
                    </button>
                  </div>

                  {/* Contenedor desplazable con pan */}
                  <div
                    style={{
                      transform: `translate3d(${pan.x}px, ${pan.y}px, 0)`,
                    }}
                    className="flex items-start gap-5 p-6 pt-14 pb-44 transition-transform duration-75 ease-out"
                  >
                    {cargando && studioCards.length === 0 ? (
                      <div className="w-[360px] rounded-2xl border border-line bg-paper-raised p-4 shadow-lg">
                        <div className="mb-3 h-5 w-44 animate-pulse rounded bg-ink/10" />
                        <div className="space-y-2.5">
                          {[1, 2, 3].map((k) => (
                            <div
                              key={k}
                              className="h-14 animate-pulse rounded-xl bg-ink/10"
                            />
                          ))}
                        </div>
                      </div>
                    ) : studioCards.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-line bg-paper-raised/90 p-8 text-center">
                        <Sparkles className="mx-auto mb-2 text-accent" size={28} />
                        <p className="text-sm font-bold">Lienzo vacío</p>
                        <p className="mt-1 text-xs text-ink-soft">
                          Usa el chat inferior para generar una plantilla o pulsa + Nueva plantilla.
                        </p>
                      </div>
                    ) : (
                      studioCards.map((card) => {
                        const isRef =
                          activeStudioRef?.kind === card.kind &&
                          activeStudioRef?.key === card.key;
                        const isSkeleton = skeletonTargetKey === card.key;

                        return (
                          <div
                            key={card.key}
                            ref={(el) => {
                              cardRefs.current[card.key] = el;
                            }}
                            data-studio-card
                            onClick={(e) => {
                              if ((e.target as HTMLElement).closest("[data-task-row]")) return;
                              setActiveStudioRef({ kind: card.kind, key: card.key });
                            }}
                            className={`w-[365px] shrink-0 rounded-2xl border-2 bg-paper-raised shadow-xl transition-all ${
                              isRef
                                ? "border-accent ring-4 ring-accent/15"
                                : "border-line hover:border-sky-400/60 hover:border-dashed"
                            }`}
                          >
                            {/* Header tarjeta */}
                            <div className="flex items-start justify-between gap-2 rounded-t-2xl border-b border-line bg-gradient-to-r from-emerald-500/10 via-sky-500/10 to-transparent p-3.5">
                              <div className="min-w-0 flex-1">
                                <div className="mb-1 flex items-center gap-1.5">
                                  {card.kind === "unsaved" ? (
                                    <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300">
                                      Sin guardar (sesión)
                                    </span>
                                  ) : card.kind === "draft" ? (
                                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-300">
                                      Borrador #{card.ordenBorrador}
                                    </span>
                                  ) : (
                                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                      Guardada #{card.plantilla.id}
                                    </span>
                                  )}
                                  {isRef && (
                                    <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-white">
                                      Referencia IA
                                    </span>
                                  )}
                                  {generandoIa && isRef && !isSkeleton && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 animate-pulse">
                                      Editando...
                                    </span>
                                  )}
                                </div>
                                <input
                                  disabled={!puedeEditar}
                                  value={card.plantilla.titulo}
                                  onChange={(e) =>
                                    mutarPlantillaStudio(card.kind, card.key, (p) => ({
                                      ...p,
                                      titulo: e.target.value,
                                    }))
                                  }
                                  placeholder="Nombre de plantilla..."
                                  className={`w-full rounded-lg px-1.5 py-0.5 text-sm font-bold text-ink outline-none focus:bg-paper-sunken transition-all ${
                                    editedHighlight?.key === card.key && editedHighlight.titulo
                                      ? "bg-emerald-500/20 ring-2 ring-emerald-400 animate-pulse"
                                      : "bg-transparent"
                                  }`}
                                />
                              </div>
                            </div>

                            {/* Lista de tareas con Skeleton Shimmer + Marquee + Drop Slots */}
                            <div className="max-h-[42vh] overflow-y-auto p-3 space-y-1">
                              {isSkeleton ? (
                                <div className="space-y-2.5 py-1">
                                  {[1, 2, 3, 4].map((s) => (
                                    <div
                                      key={s}
                                      className="rounded-xl border border-line bg-paper-sunken p-3"
                                    >
                                      <div className="mb-2 h-3 w-3/4 animate-pulse rounded bg-ink/15" />
                                      <div className="h-2.5 w-1/2 animate-pulse rounded bg-ink/10" />
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <>
                                  {card.plantilla.actividades.map((act, idx) => {
                                    const slotId = `${card.key}-slot-${idx}`;
                                    const taskDragId = `${card.key}-${idx}`;
                                    const isTaskSel =
                                      isRef && selectedTaskIndex === idx;
                                    const isTaskEdited =
                                      editedHighlight?.key === card.key &&
                                      editedHighlight.indices.includes(idx);
                                    const isBeingDragged = draggingTaskKey === taskDragId;
                                    const exts = parseExts(act.tiposArchivosPermitidos);

                                    return (
                                      <React.Fragment key={`${card.key}-act-${idx}`}>
                                        <div
                                          onDragOver={(e) => {
                                            if (!puedeEditar) return;
                                            e.preventDefault();
                                            setDropSlotHover(slotId);
                                          }}
                                          onDragLeave={() => setDropSlotHover(null)}
                                          onDrop={(e) => {
                                            e.preventDefault();
                                            handleDropEnSlot(card.kind, card.key, idx);
                                          }}
                                          className={`rounded-lg transition-all duration-150 ${
                                            dropSlotHover === slotId
                                              ? "flex h-10 items-center justify-center border-2 border-dashed border-accent bg-accent/15 text-[11px] font-bold text-accent shadow-inner"
                                              : "h-2"
                                          }`}
                                        >
                                          {dropSlotHover === slotId
                                            ? `↕ Soltar en posición ${idx + 1}`
                                            : ""}
                                        </div>

                                        <div
                                          data-task-row
                                          draggable={puedeEditar}
                                          onDragStart={() => {
                                            setDraggingTaskKey(taskDragId);
                                            dragRef.current = {
                                              kind: "move",
                                              sourceKind: card.kind,
                                              sourceKey: card.key,
                                              taskIndex: idx,
                                            };
                                          }}
                                          onDragEnd={() => {
                                            setDraggingTaskKey(null);
                                            setDropSlotHover(null);
                                          }}
                                          onClick={() => {
                                            setActiveStudioRef({
                                              kind: card.kind,
                                              key: card.key,
                                            });
                                            setSelectedTaskIndex(idx);
                                            setSideTab("inspector");
                                          }}
                                          className={`group flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition-all duration-200 ${
                                            isBeingDragged
                                              ? "scale-[0.97] opacity-40 ring-2 ring-accent/60 border-accent"
                                              : isTaskEdited
                                              ? "border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-400/40 animate-pulse"
                                              : isTaskSel
                                              ? "border-accent bg-accent/10 shadow-sm"
                                              : "border-line bg-paper-sunken/70 hover:border-dashed hover:border-sky-400 hover:bg-paper-sunken"
                                          }`}
                                        >
                                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-[11px] font-extrabold text-sky-600 dark:text-sky-300">
                                            {idx + 1}
                                          </div>
                                          <div className="min-w-0 flex-1">
                                            <div className="flex items-center justify-between gap-1">
                                              <p className="truncate text-xs font-bold text-ink">
                                                {act.titulo || "Tarea sin nombre"}
                                              </p>
                                              {puedeEditar && (
                                                <GripVertical
                                                  size={13}
                                                  className="shrink-0 text-ink-faint opacity-40 group-hover:opacity-100"
                                                />
                                              )}
                                            </div>
                                            <div className="mt-1 flex flex-wrap gap-1">
                                              {exts.map((ext) => (
                                                <span
                                                  key={ext}
                                                  className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-600 dark:text-sky-300"
                                                >
                                                  {ext}
                                                </span>
                                              ))}
                                              <span className="rounded bg-ink/5 px-1.5 py-0.5 text-[10px] text-ink-soft">
                                                {act.tamanoMaximoMb ?? 15}MB
                                              </span>
                                              <span className="rounded bg-ink/5 px-1.5 py-0.5 text-[10px] text-ink-soft">
                                                {act.fechaLimite
                                                  ? act.fechaLimite.slice(0, 10)
                                                  : "Sin fecha"}
                                              </span>
                                            </div>
                                          </div>
                                        </div>
                                      </React.Fragment>
                                    );
                                  })}

                                  {/* Slot final para soltar al final */}
                                  <div
                                    onDragOver={(e) => {
                                      if (!puedeEditar) return;
                                      e.preventDefault();
                                      setDropSlotHover(`${card.key}-end`);
                                    }}
                                    onDragLeave={() => setDropSlotHover(null)}
                                    onDrop={(e) => {
                                      e.preventDefault();
                                      handleDropEnSlot(
                                        card.kind,
                                        card.key,
                                        card.plantilla.actividades.length
                                      );
                                    }}
                                    className={`mt-1 flex items-center justify-center rounded-xl border border-dashed text-[11px] transition-all ${
                                      dropSlotHover === `${card.key}-end`
                                        ? "h-10 border-accent bg-accent/15 font-bold text-accent"
                                        : "h-7 border-line/70 text-ink-faint"
                                    }`}
                                  >
                                    Arrastra objetos aquí
                                  </div>
                                </>
                              )}
                            </div>

                            {/* Footer de tarjeta */}
                            {puedeEditar && (
                              <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    mutarPlantillaStudio(card.kind, card.key, (p) => ({
                                      ...p,
                                      actividades: [
                                        ...p.actividades,
                                        { ...nuevaActividad(), titulo: `Tarea ${p.actividades.length + 1}` },
                                      ],
                                    }));
                                    setActiveStudioRef({ kind: card.kind, key: card.key });
                                    setSelectedTaskIndex(card.plantilla.actividades.length);
                                    setSideTab("inspector");
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] font-semibold text-ink-soft hover:border-accent hover:text-ink"
                                >
                                  <Plus size={12} /> Tarea
                                </button>

                                <div className="flex items-center gap-1.5">
                                  {card.kind === "unsaved" && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setUnsavedCards((prev) =>
                                          prev.filter((u) => u.key !== card.key)
                                        );
                                        if (isRef) setActiveStudioRef(null);
                                      }}
                                      className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                                      title="Descartar"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                  {card.kind === "draft" && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        persistirBorradores((prev) =>
                                          prev.filter((b) => b.draftKey !== card.key)
                                        )
                                      }
                                      className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                                      title="Eliminar borrador"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                  {(card.kind === "saved" || card.kind === "unsaved") && (
                                    <button
                                      type="button"
                                      onClick={() => moverABorrador(card.kind as "saved" | "unsaved", card.key)}
                                      className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-600 hover:bg-amber-500/20 dark:text-amber-300"
                                    >
                                      Borrador
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={guardando}
                                    onClick={() => void guardarDesdeStudioEnBd(card.kind, card.key)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50"
                                  >
                                    <Save size={12} /> Guardar
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Barra inferior Liquid Glass sobrepuesta */}
                  {puedeEditar && (
                    <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex flex-col gap-2">
                      <div className="pointer-events-auto mx-auto w-full max-w-3xl rounded-2xl border border-white/45 bg-white/75 p-3 shadow-[0_20px_50px_rgba(0,0,0,0.28)] backdrop-blur-2xl dark:border-white/15 dark:bg-slate-900/75">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-0.5 font-bold text-accent">
                              <Sparkles size={11} />
                              {activeStudioCard
                                ? `Editando: @${activeStudioCard.plantilla.titulo || "Sin nombre"}`
                                : "Modo: Crear nueva plantilla"}
                            </span>
                            {generandoIa && (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-300">
                                <Loader2 size={12} className="animate-spin" />
                                Analizando instrucciones y generando estructura...
                              </span>
                            )}
                          </div>
                          {activeStudioCard && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveStudioRef(null);
                                setSelectedTaskIndex(null);
                              }}
                              className="text-[11px] font-semibold text-ink-soft hover:text-ink"
                            >
                              Deseleccionar (crear nueva)
                            </button>
                          )}
                        </div>

                        <div className="flex items-end gap-2">
                          <button
                            type="button"
                            onClick={toggleVozStudio}
                            title="Dictar por voz"
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                              escuchandoVoz
                                ? "border-rose-500 bg-rose-500 text-white animate-pulse"
                                : "border-line bg-paper/70 text-ink-soft hover:border-accent hover:text-ink"
                            }`}
                          >
                            {escuchandoVoz ? <MicOff size={16} /> : <Mic size={16} />}
                          </button>
                          <textarea
                            rows={1}
                            value={studioPrompt}
                            onChange={(e) => setStudioPrompt(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                void ejecutarPromptStudio();
                              }
                            }}
                            placeholder={
                              activeStudioCard
                                ? `Ej: "agrega una tarea después de Banner, se llamará Portafolio, de tipo pdf"...`
                                : `Ej: "genera una plantilla Presentación Final con 5 tareas: Logo (solo foto)..."`
                            }
                            className="max-h-24 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-xs md:text-sm text-ink outline-none placeholder:text-ink-faint"
                          />
                          <button
                            type="button"
                            disabled={generandoIa || !studioPrompt.trim()}
                            onClick={() => void ejecutarPromptStudio()}
                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-white shadow-sm hover:opacity-90 disabled:opacity-45"
                          >
                            <Send size={13} />
                            {generandoIa ? "Generando..." : "Generar"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Panel Derecho: Paleta + Inspector + JSON */}
                <aside className="flex h-[74vh] min-h-[540px] flex-col overflow-hidden rounded-2xl border border-line bg-paper-raised">
                  <div className="grid grid-cols-3 border-b border-line bg-paper-sunken/50">
                    {(
                      [
                        { id: "paleta", label: "Paleta", icon: Layers3 },
                        { id: "inspector", label: "Inspector", icon: SlidersHorizontal },
                        { id: "json", label: "JSON", icon: Code2 },
                      ] as const
                    ).map((tab) => {
                      const Icon = tab.icon;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSideTab(tab.id)}
                          className={`flex items-center justify-center gap-1.5 border-b-2 py-3 text-xs font-bold transition-colors ${
                            sideTab === tab.id
                              ? "border-accent bg-paper-raised text-ink"
                              : "border-transparent text-ink-soft hover:text-ink"
                          }`}
                        >
                          <Icon size={13} /> {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex-1 overflow-y-auto p-4">
                    {sideTab === "paleta" && (
                      <div className="space-y-3">
                        <p className="text-xs text-ink-soft">
                          Arrastra un bloque dentro de cualquier plantilla del lienzo para insertarlo en el orden exacto:
                        </p>
                        {PRESETS_PALETA.map((p) => {
                          const Icon = p.icon;
                          return (
                            <div
                              key={p.key}
                              draggable={puedeEditar}
                              onDragStart={() => {
                                dragRef.current = {
                                  kind: "preset",
                                  actividad: structuredClone(p.actividad),
                                };
                              }}
                              className="flex cursor-grab items-center gap-3 rounded-xl border border-line bg-paper-sunken/60 p-3 transition-all hover:border-accent"
                            >
                              <div
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${p.color}`}
                              >
                                <Icon size={17} />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-ink">{p.titulo}</p>
                                <p className="text-[11px] text-ink-soft">{p.subtitulo}</p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {sideTab === "inspector" && (
                      <>
                        {!activeStudioCard || !selectedTask || selectedTaskIndex === null ? (
                          <div className="py-10 text-center text-xs text-ink-soft">
                            Haz clic en cualquier tarea del lienzo para editar su nombre, orden, extensiones, tamaño o fechas.
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <div>
                              <label className="text-[11px] font-bold uppercase text-ink-soft">
                                Nombre de tarea
                              </label>
                              <input
                                disabled={!puedeEditar}
                                className={`${campo} mt-1`}
                                value={selectedTask.titulo}
                                onChange={(e) =>
                                  mutarPlantillaStudio(
                                    activeStudioCard.kind,
                                    activeStudioCard.key,
                                    (p) => ({
                                      ...p,
                                      actividades: p.actividades.map((a, i) =>
                                        i === selectedTaskIndex
                                          ? { ...a, titulo: e.target.value }
                                          : a
                                      ),
                                    })
                                  )
                                }
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="text-[11px] font-bold uppercase text-ink-soft">
                                  Orden (1..{activeStudioCard.plantilla.actividades.length})
                                </label>
                                <input
                                  disabled={!puedeEditar}
                                  type="number"
                                  min={1}
                                  max={activeStudioCard.plantilla.actividades.length}
                                  className={`${campo} mt-1`}
                                  value={selectedTaskIndex + 1}
                                  onChange={(e) => {
                                    const destino = Math.max(
                                      0,
                                      Math.min(
                                        activeStudioCard.plantilla.actividades.length - 1,
                                        Number(e.target.value) - 1
                                      )
                                    );
                                    mutarPlantillaStudio(
                                      activeStudioCard.kind,
                                      activeStudioCard.key,
                                      (p) => {
                                        const acts = [...p.actividades];
                                        const [mov] = acts.splice(selectedTaskIndex, 1);
                                        acts.splice(destino, 0, mov);
                                        return { ...p, actividades: acts };
                                      }
                                    );
                                    setSelectedTaskIndex(destino);
                                  }}
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-bold uppercase text-ink-soft">
                                  Máx. MB
                                </label>
                                <input
                                  disabled={!puedeEditar}
                                  type="number"
                                  min={1}
                                  className={`${campo} mt-1`}
                                  value={selectedTask.tamanoMaximoMb ?? 15}
                                  onChange={(e) =>
                                    mutarPlantillaStudio(
                                      activeStudioCard.kind,
                                      activeStudioCard.key,
                                      (p) => ({
                                        ...p,
                                        actividades: p.actividades.map((a, i) =>
                                          i === selectedTaskIndex
                                            ? { ...a, tamanoMaximoMb: Number(e.target.value) }
                                            : a
                                        ),
                                      })
                                    )
                                  }
                                />
                              </div>
                            </div>

                            <div>
                              <label className="text-[11px] font-bold uppercase text-ink-soft">
                                Formatos admitidos
                              </label>
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {EXTENSIONES_RAPIDAS.map((ext) => {
                                  const actualExts = parseExts(selectedTask.tiposArchivosPermitidos);
                                  const activo = actualExts.includes(ext);
                                  return (
                                    <button
                                      key={ext}
                                      type="button"
                                      disabled={!puedeEditar}
                                      onClick={() => {
                                        const next = activo
                                          ? actualExts.filter((x) => x !== ext)
                                          : [...actualExts, ext];
                                        mutarPlantillaStudio(
                                          activeStudioCard.kind,
                                          activeStudioCard.key,
                                          (p) => ({
                                            ...p,
                                            actividades: p.actividades.map((a, i) =>
                                              i === selectedTaskIndex
                                                ? { ...a, tiposArchivosPermitidos: next.join(", ") }
                                                : a
                                            ),
                                          })
                                        );
                                      }}
                                      className={`rounded-lg border px-2 py-1 font-mono text-[11px] font-bold transition-colors ${
                                        activo
                                          ? "border-accent bg-accent/15 text-accent"
                                          : "border-line text-ink-soft hover:text-ink"
                                      }`}
                                    >
                                      {ext}
                                    </button>
                                  );
                                })}
                              </div>
                              <input
                                disabled={!puedeEditar}
                                className={`${campo} mt-2 font-mono text-xs`}
                                value={selectedTask.tiposArchivosPermitidos || ""}
                                onChange={(e) =>
                                  mutarPlantillaStudio(
                                    activeStudioCard.kind,
                                    activeStudioCard.key,
                                    (p) => ({
                                      ...p,
                                      actividades: p.actividades.map((a, i) =>
                                        i === selectedTaskIndex
                                          ? { ...a, tiposArchivosPermitidos: e.target.value }
                                          : a
                                      ),
                                    })
                                  )
                                }
                              />
                            </div>

                            <div>
                              <label className="text-[11px] font-bold uppercase text-ink-soft">
                                Fecha límite (opcional — sin definir por defecto)
                              </label>
                              <input
                                disabled={!puedeEditar}
                                type="datetime-local"
                                className={`${campo} mt-1`}
                                value={
                                  selectedTask.fechaLimite
                                    ? selectedTask.fechaLimite.slice(0, 16)
                                    : ""
                                }
                                onChange={(e) =>
                                  mutarPlantillaStudio(
                                    activeStudioCard.kind,
                                    activeStudioCard.key,
                                    (p) => ({
                                      ...p,
                                      actividades: p.actividades.map((a, i) =>
                                        i === selectedTaskIndex
                                          ? { ...a, fechaLimite: e.target.value || null }
                                          : a
                                      ),
                                    })
                                  )
                                }
                              />
                            </div>

                            {puedeEditar && (
                              <button
                                type="button"
                                onClick={() => {
                                  mutarPlantillaStudio(
                                    activeStudioCard.kind,
                                    activeStudioCard.key,
                                    (p) => ({
                                      ...p,
                                      actividades: p.actividades.filter(
                                        (_, i) => i !== selectedTaskIndex
                                      ),
                                    })
                                  );
                                  setSelectedTaskIndex(null);
                                }}
                                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2 text-xs font-bold text-rose-500 hover:bg-rose-500/20"
                              >
                                <Trash2 size={13} /> Quitar tarea
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    )}

                    {sideTab === "json" && (
                      <div className="space-y-2">
                        <p className="text-[11px] text-ink-soft">
                          JSON estructurado enviado a la IA cuando editas esta plantilla:
                        </p>
                        <pre className="max-h-[55vh] overflow-auto rounded-xl border border-line bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                          {JSON.stringify(
                            activeStudioCard?.plantilla || { info: "Selecciona una plantilla" },
                            null,
                            2
                          )}
                        </pre>
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            )}

            {/* ══════════════ MODO 2: BORRADORES ══════════════ */}
            {modoVista === "borradores" && (
              <section className="rounded-2xl border border-line bg-paper-raised p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold">Borradores de Plantillas</h2>
                    <p className="text-xs text-ink-soft">
                      Se muestran en el orden en que fueron creados o editados en Studio antes de guardarlos en BD.
                    </p>
                  </div>
                </div>
                {borradores.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-line p-10 text-center text-sm text-ink-soft">
                    No tienes borradores pendientes. Crea uno desde <strong>Studio IA</strong> o con <strong>+ Nueva plantilla</strong>.
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {borradores.map((b) => (
                      <div
                        key={b.draftKey}
                        className="flex flex-col justify-between rounded-2xl border border-line bg-paper-sunken/50 p-4"
                      >
                        <div>
                          <div className="mb-2 flex items-center justify-between">
                            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-600 dark:text-amber-300">
                              Orden #{b.ordenBorrador}
                            </span>
                            <span className="text-[11px] text-ink-faint">
                              {b.plantilla.actividades.length} tarea(s)
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-ink">
                            {b.plantilla.titulo || "Borrador sin nombre"}
                          </h3>
                          <ul className="mt-2 space-y-1 text-xs text-ink-soft">
                            {b.plantilla.actividades.slice(0, 5).map((a, i) => (
                              <li key={i} className="truncate">
                                {i + 1}. {a.titulo || "Sin nombre"}{" "}
                                <span className="font-mono text-[10px] text-sky-500">
                                  ({a.tiposArchivosPermitidos || ".pdf"})
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveStudioRef({ kind: "draft", key: b.draftKey });
                              setSelectedTaskIndex(
                                b.plantilla.actividades.length > 0 ? 0 : null
                              );
                              setModoVista("studio");
                            }}
                            className="flex-1 rounded-xl border border-line px-3 py-1.5 text-xs font-semibold hover:border-accent"
                          >
                            Seguir en Studio
                          </button>
                          {puedeEditar && (
                            <button
                              type="button"
                              onClick={() => void guardarDesdeStudioEnBd("draft", b.draftKey)}
                              className="rounded-xl bg-accent px-3 py-1.5 text-xs font-bold text-white"
                            >
                              Guardar
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* ══════════════ MODO 3: VISTA NORMAL ══════════════ */}
            {modoVista === "normal" && (
              <div className="grid gap-5 lg:grid-cols-[290px_minmax(0,1fr)]">
                <section className="rounded-2xl border border-line bg-paper-raised p-4">
                  <h2 className="mb-3 font-bold">Plantillas existentes</h2>
                  {cargando && <p className="text-sm text-ink-soft">Cargando...</p>}
                  {!cargando && plantillas.length === 0 && (
                    <p className="text-sm text-ink-soft">Aún no hay plantillas.</p>
                  )}
                  <div className="space-y-2">
                    {plantillas.map((p) => (
                      <div
                        key={p.id}
                        className={`rounded-xl border p-3 ${
                          actual?.id === p.id ? "border-accent bg-accent/10" : "border-line"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => editar(p)}
                          className="w-full text-left"
                        >
                          <span className="flex items-center gap-2 font-semibold">
                            <Layers3 size={16} className="text-accent" /> {p.titulo}
                          </span>
                          <span className="mt-1 block text-xs text-ink-soft">
                            {p.actividades.length} tarea{p.actividades.length === 1 ? "" : "s"}
                          </span>
                        </button>
                        {puedeEditar && (
                          <button
                            type="button"
                            onClick={() => void eliminar(p)}
                            className="mt-2 flex items-center gap-1 text-xs text-red-600 hover:underline"
                          >
                            <Trash2 size={13} /> Eliminar
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded-2xl border border-line bg-paper-raised p-5">
                  {!actual ? (
                    <div className="flex min-h-64 flex-col items-center justify-center text-center text-ink-soft">
                      <Layers3 size={34} className="mb-3 text-accent" />
                      <p>Selecciona una plantilla para editarla o crea una nueva.</p>
                    </div>
                  ) : (
                    <>
                      <div className="mb-5 flex items-center justify-between">
                        <h2 className="text-lg font-bold">
                          {actual.id ? "Editar plantilla" : "Nueva plantilla"}
                        </h2>
                        <button
                          type="button"
                          onClick={() => setActual(null)}
                          aria-label="Cerrar editor"
                        >
                          <X size={18} />
                        </button>
                      </div>
                      <div className="rounded-xl border border-line">
                        <button
                          type="button"
                          aria-expanded={moduloAbierto}
                          aria-controls="datos-modulo-plantilla"
                          onClick={() => setModuloAbierto((prev) => !prev)}
                          className="flex w-full items-center justify-between gap-3 p-4 text-left hover:bg-paper-sunken/50"
                        >
                          <span className="min-w-0">
                            <span className="block text-sm font-bold">
                              Nombre y descripción del módulo
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-ink-soft">
                              {actual.titulo || "Módulo sin nombre"}
                            </span>
                          </span>
                          <ChevronDown
                            size={18}
                            className={`shrink-0 transition-transform ${
                              moduloAbierto ? "rotate-180" : ""
                            }`}
                          />
                        </button>
                        {moduloAbierto && (
                          <div
                            id="datos-modulo-plantilla"
                            className="grid gap-4 border-t border-line p-4 md:grid-cols-2"
                          >
                            <label className="text-sm font-semibold">
                              Nombre del módulo *
                              <input
                                disabled={!puedeEditar}
                                className={`${campo} mt-1`}
                                value={actual.titulo}
                                maxLength={180}
                                onChange={(e) =>
                                  setActual({ ...actual, titulo: e.target.value })
                                }
                              />
                            </label>
                            <label className="text-sm font-semibold">
                              Descripción del módulo
                              <textarea
                                disabled={!puedeEditar}
                                className={`${campo} mt-1`}
                                rows={2}
                                value={actual.descripcion || ""}
                                onChange={(e) =>
                                  setActual({ ...actual, descripcion: e.target.value })
                                }
                              />
                            </label>
                          </div>
                        )}
                      </div>
                      <div className="my-5 flex items-center justify-between border-b border-line pb-2">
                        <h3 className="font-bold">Tareas del módulo</h3>
                        {puedeEditar && (
                          <button
                            type="button"
                            onClick={() =>
                              setActual({
                                ...actual,
                                actividades: [...actual.actividades, nuevaActividad()],
                              })
                            }
                            className="flex items-center gap-1 text-sm font-semibold text-accent"
                          >
                            <Plus size={15} /> Agregar tarea
                          </button>
                        )}
                      </div>
                      {actual.actividades.length === 0 && (
                        <p className="mb-4 text-sm text-red-600">
                          Agrega al menos una tarea para guardar la plantilla.
                        </p>
                      )}
                      <div className="space-y-3">
                        {actual.actividades.map((a, i) => (
                          <div
                            key={`${a.id || "nueva"}-${i}`}
                            className="rounded-xl border border-line bg-paper-sunken/40"
                          >
                            <div className="flex items-center gap-2 p-3">
                              <button
                                type="button"
                                aria-expanded={tareasAbiertas.has(i)}
                                aria-controls={`datos-tarea-plantilla-${i}`}
                                onClick={() => alternarTarea(i)}
                                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left hover:bg-paper-sunken"
                              >
                                <ChevronDown
                                  size={17}
                                  className={`shrink-0 transition-transform ${
                                    tareasAbiertas.has(i) ? "rotate-180" : ""
                                  }`}
                                />
                                <span className="min-w-0">
                                  <span className="block text-xs font-semibold text-ink-soft">
                                    Tarea {i + 1}
                                  </span>
                                  <span className="block truncate text-sm font-bold">
                                    {a.titulo || "Tarea sin nombre"}
                                  </span>
                                </span>
                              </button>
                              {puedeEditar && (
                                <div className="flex shrink-0 gap-2">
                                  <button
                                    type="button"
                                    onClick={() => moverActividad(i, -1)}
                                    disabled={i === 0}
                                    aria-label="Subir tarea"
                                    className="disabled:opacity-30"
                                  >
                                    <ArrowUp size={16} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moverActividad(i, 1)}
                                    disabled={i === actual.actividades.length - 1}
                                    aria-label="Bajar tarea"
                                    className="disabled:opacity-30"
                                  >
                                    <ArrowDown size={16} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => quitarActividad(i)}
                                    aria-label="Eliminar tarea"
                                    className="text-red-600"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </div>
                              )}
                            </div>
                            {tareasAbiertas.has(i) && (
                              <div
                                id={`datos-tarea-plantilla-${i}`}
                                className="border-t border-line p-4"
                              >
                                <div className="grid gap-3 md:grid-cols-2">
                                  <label className="text-xs font-semibold">
                                    Nombre de la tarea *
                                    <input
                                      disabled={!puedeEditar}
                                      className={`${campo} mt-1`}
                                      value={a.titulo}
                                      maxLength={180}
                                      onChange={(e) =>
                                        actualizarActividad(i, { titulo: e.target.value })
                                      }
                                    />
                                  </label>
                                  <label className="text-xs font-semibold">
                                    Formatos permitidos
                                    <input
                                      disabled={!puedeEditar}
                                      className={`${campo} mt-1`}
                                      value={a.tiposArchivosPermitidos || ""}
                                      placeholder=".pdf, .docx"
                                      onChange={(e) =>
                                        actualizarActividad(i, {
                                          tiposArchivosPermitidos: e.target.value,
                                        })
                                      }
                                    />
                                  </label>
                                  <label className="text-xs font-semibold md:col-span-2">
                                    Descripción e indicaciones
                                    <textarea
                                      disabled={!puedeEditar}
                                      className={`${campo} mt-1`}
                                      rows={2}
                                      value={a.descripcion || ""}
                                      onChange={(e) =>
                                        actualizarActividad(i, {
                                          descripcion: e.target.value,
                                        })
                                      }
                                    />
                                  </label>
                                  <label className="text-xs font-semibold">
                                    Tamaño máximo (MB)
                                    <input
                                      disabled={!puedeEditar}
                                      type="number"
                                      min={1}
                                      className={`${campo} mt-1`}
                                      value={a.tamanoMaximoMb ?? 15}
                                      onChange={(e) =>
                                        actualizarActividad(i, {
                                          tamanoMaximoMb: Number(e.target.value),
                                        })
                                      }
                                    />
                                  </label>
                                  <label className="text-xs font-semibold">
                                    Puntaje máximo
                                    <input
                                      disabled={!puedeEditar}
                                      type="number"
                                      min={0}
                                      step="0.1"
                                      className={`${campo} mt-1`}
                                      value={a.puntajeMaximo ?? 100}
                                      onChange={(e) =>
                                        actualizarActividad(i, {
                                          puntajeMaximo: Number(e.target.value),
                                        })
                                      }
                                    />
                                  </label>
                                </div>
                                <div className="mt-3 grid gap-3 rounded-xl border border-line bg-paper p-3 md:grid-cols-3">
                                  <div className="md:col-span-3 text-xs font-bold text-ink">
                                    Fechas globales precargadas (opcional)
                                  </div>
                                  <label className="text-xs font-semibold">
                                    Apertura / Habilitación
                                    <input
                                      disabled={!puedeEditar}
                                      type="datetime-local"
                                      className={`${campo} mt-1`}
                                      value={
                                        a.fechaHabilitacion
                                          ? a.fechaHabilitacion.slice(0, 16)
                                          : ""
                                      }
                                      onChange={(e) =>
                                        actualizarActividad(i, {
                                          fechaHabilitacion: e.target.value || null,
                                        })
                                      }
                                    />
                                  </label>
                                  <label className="text-xs font-semibold">
                                    Fecha de entrega regular
                                    <input
                                      disabled={!puedeEditar}
                                      type="datetime-local"
                                      className={`${campo} mt-1`}
                                      value={a.fechaEntrega ? a.fechaEntrega.slice(0, 16) : ""}
                                      onChange={(e) =>
                                        actualizarActividad(i, {
                                          fechaEntrega: e.target.value || null,
                                        })
                                      }
                                    />
                                  </label>
                                  <label className="text-xs font-semibold">
                                    Fecha límite / corte
                                    <input
                                      disabled={!puedeEditar}
                                      type="datetime-local"
                                      className={`${campo} mt-1`}
                                      value={a.fechaLimite ? a.fechaLimite.slice(0, 16) : ""}
                                      onChange={(e) =>
                                        actualizarActividad(i, {
                                          fechaLimite: e.target.value || null,
                                        })
                                      }
                                    />
                                  </label>
                                </div>
                                <div className="mt-3 flex flex-wrap items-center gap-4">
                                  <label className="flex items-center gap-2 text-sm">
                                    <input
                                      disabled={!puedeEditar}
                                      type="checkbox"
                                      checked={a.visibleJurados}
                                      onChange={(e) =>
                                        actualizarActividad(i, {
                                          visibleJurados: e.target.checked,
                                        })
                                      }
                                    />{" "}
                                    Visible para jurados
                                  </label>
                                  <label className="flex items-center gap-2 text-sm">
                                    <input
                                      disabled={!puedeEditar}
                                      type="checkbox"
                                      checked={a.entregaGrupal}
                                      onChange={(e) =>
                                        actualizarActividad(i, {
                                          entregaGrupal: e.target.checked,
                                        })
                                      }
                                    />{" "}
                                    Entrega grupal
                                  </label>
                                  <label className="flex items-center gap-2 text-sm">
                                    <input
                                      disabled={!puedeEditar}
                                      type="checkbox"
                                      checked={Boolean(a.habilitada)}
                                      onChange={(e) =>
                                        actualizarActividad(i, {
                                          habilitada: e.target.checked,
                                        })
                                      }
                                    />{" "}
                                    Habilitar recepción por defecto
                                  </label>
                                </div>
                                {puedeEditar && (
                                  <div className="mt-4 border-t border-line pt-3">
                                    <label className="text-xs font-bold">
                                      Archivos de indicaciones
                                    </label>
                                    <input
                                      type="file"
                                      disabled={subiendo === i}
                                      onChange={(e) => {
                                        void subirAdjunto(i, e.target.files?.[0]);
                                        e.target.value = "";
                                      }}
                                      className="mt-2 block w-full text-xs text-ink-soft"
                                    />
                                    {subiendo === i && (
                                      <p className="mt-1 text-xs text-ink-soft">
                                        Subiendo archivo...
                                      </p>
                                    )}
                                    {(a.adjuntos || []).map((adjunto, j) => (
                                      <div
                                        key={`${adjunto.ruta}-${j}`}
                                        className="mt-2 flex items-center gap-2 rounded-lg bg-paper-sunken p-2 text-xs"
                                      >
                                        <span className="min-w-0 flex-1 truncate">
                                          {adjunto.nombre}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            actualizarActividad(i, {
                                              adjuntos: a.adjuntos?.filter((_, k) => k !== j),
                                            })
                                          }
                                          className="text-red-600"
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                      {puedeEditar && (
                        <button
                          type="button"
                          disabled={guardando}
                          onClick={() => void guardar()}
                          className="mt-5 flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                        >
                          <Save size={16} />{" "}
                          {guardando ? "Guardando..." : "Guardar plantilla"}
                        </button>
                      )}
                    </>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </main>

      {modalTipos && puedeEditar && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Tipos de convocatoria"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line bg-paper-raised p-5 text-ink shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Tipos de convocatoria</h2>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setModalTipos(false)}
              >
                <X size={20} />
              </button>
            </div>
            <p className="mt-2 text-sm text-ink-soft">
              Selecciona y ordena las plantillas que se crearán automáticamente en futuras convocatorias.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {TIPOS.map((tipo) => (
                <button
                  key={tipo.id}
                  type="button"
                  onClick={() => elegirTipo(tipo.id)}
                  className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                    tipoActivo === tipo.id
                      ? "border-accent bg-accent text-white"
                      : "border-line"
                  }`}
                >
                  {tipo.label}
                </button>
              ))}
            </div>
            <section className="mt-5" aria-label="Plantillas asignadas">
              <h3 className="mb-2 text-sm font-bold">
                Plantillas asignadas ({seleccion.length})
              </h3>
              {seleccion.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line p-4 text-sm text-ink-soft">
                  Este tipo de convocatoria aún no tiene plantillas asignadas.
                </p>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {seleccion.map((id, i) => (
                    <div
                      key={id}
                      className="flex items-center gap-2 rounded-xl bg-paper-sunken p-2 text-sm"
                    >
                      <span className="w-6 text-center font-bold">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {plantillas.find((p) => p.id === id)?.titulo}
                      </span>
                      <button
                        type="button"
                        disabled={i === 0}
                        onClick={() => moverAsignacion(i, -1)}
                        className="disabled:opacity-30"
                      >
                        <ArrowUp size={16} />
                      </button>
                      <button
                        type="button"
                        disabled={i === seleccion.length - 1}
                        onClick={() => moverAsignacion(i, 1)}
                        className="disabled:opacity-30"
                      >
                        <ArrowDown size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSeleccion((prev) => prev.filter((x) => x !== id))
                        }
                        className="text-red-600"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section className="mt-5" aria-label="Buscar plantillas disponibles">
              <h3 className="mb-2 text-sm font-bold">Añadir plantilla</h3>
              <div className="relative">
                <Search
                  size={17}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft"
                />
                <input
                  type="search"
                  value={busquedaPlantilla}
                  onChange={(e) => setBusquedaPlantilla(e.target.value)}
                  placeholder="Buscar plantilla por nombre..."
                  className={`${campo} pl-10`}
                />
              </div>
              <div className="mt-2 max-h-48 space-y-2 overflow-y-auto pr-1">
                {disponiblesMostradas.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSeleccion((prev) => [...prev, p.id!])}
                    className="flex w-full items-center gap-3 rounded-xl border border-line p-3 text-left text-sm hover:border-accent hover:bg-accent/5"
                  >
                    <Plus size={16} className="shrink-0 text-accent" />
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {p.titulo}
                    </span>
                    <span className="shrink-0 text-xs text-ink-soft">
                      {p.actividades.length} tarea{p.actividades.length === 1 ? "" : "s"}
                    </span>
                  </button>
                ))}
              </div>
            </section>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalTipos(false)}
                className="rounded-xl border border-line px-4 py-2 text-sm"
              >
                Cerrar
              </button>
              <button
                type="button"
                disabled={guardando}
                onClick={() => void guardarTipo()}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                Guardar cambios
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
