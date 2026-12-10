"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  Bot,
  X,
  Send,
  Mic,
  MicOff,
  Sparkles,
  ArrowRight,
  RotateCcw,
  CheckCircle2,
  Clock,
  Loader2,
  Compass,
  Download,
  FileText,
  ShieldCheck,
  Volume2,
  VolumeX,
  Copy,
  Camera,
  ImagePlus,
  Trash2,
} from "lucide-react";
import {
  copilotoAPI,
  CopilotoChatMessage,
  CopilotoConfirmacionPendiente,
  CopilotoOpcionNavegacion,
  CopilotoReporteGenerado,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import AgenteConvocatoriaModal from "@/components/moodle/modals/AgenteConvocatoriaModal";

interface ChatItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  imagenPreview?: string;
  imagenNombre?: string;
  opciones?: CopilotoOpcionNavegacion[];
  confirmacion?: CopilotoConfirmacionPendiente | null;
  confirmacionResuelta?: boolean;
  reporte?: CopilotoReporteGenerado | null;
}

const SUGERENCIAS_POR_ROL: Record<string, string[]> = {
  ESTUDIANTE: [
    "Mis tareas pendientes",
    "Ir a mis aulas",
    "Ver convocatorias",
    "Ir a mi perfil",
  ],
  DOCENTE: [
    "Entregas por calificar",
    "Mis aulas asignadas",
    "Crear nueva convocatoria",
    "Ir a reportes",
  ],
  ADMIN: [
    "Pendientes por revisar",
    "Publicar todas las ferias en borrador",
    "Crear una convocatoria",
    "Ir a reportes",
  ],
  JURADO: [
    "Proyectos por evaluar",
    "Ir a evaluaciones",
    "Ir a mi perfil",
  ],
};

const BUBBLE_SIZE = 56;
const EDGE_GAP = 16;

export default function CopilotoWidget() {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [abierto, setAbierto] = useState(false);
  const [input, setInput] = useState("");
  const [cargando, setCargando] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [transcribiendo, setTranscribiendo] = useState(false);
  const [vozActiva, setVozActiva] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      const saved = localStorage.getItem("copiloto_voice_enabled");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [vozPerfil, setVozPerfil] = useState<string>(() => {
    if (typeof window === "undefined") return "natural";
    try {
      return localStorage.getItem("copiloto_voice_profile") || "natural";
    } catch {
      return "natural";
    }
  });
  const [draftConvocatoria, setDraftConvocatoria] = useState<Record<string, any> | null>(null);
  const [contextoActivo, setContextoActivo] = useState<Record<string, any> | null>(null);
  const [portadaCache, setPortadaCache] = useState<{ dataUrl: string; name: string } | null>(null);
  const [portadaEnBarra, setPortadaEnBarra] = useState<{ dataUrl: string; name: string } | null>(null);
  const [portadaModalOpen, setPortadaModalOpen] = useState(false);
  const [errorVoz, setErrorVoz] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const [transicionandoAgente, setTransicionandoAgente] = useState(false);
  const [agenteConvocatoriaAbierto, setAgenteConvocatoriaAbierto] =
    useState(false);

  const rol = user?.rol || "ESTUDIANTE";
  const nombreCorto = user?.nombre ? user.nombre.split(" ")[0] : "Hola";
  const cacheKey = `copiloto_chat_cache_${user?.id || "guest"}`;
  const draftKey = `copiloto_draft_conv_${user?.id || "guest"}`;
  const ctxKey = `copiloto_ctx_cache_${user?.id || "guest"}`;
  const portadaCacheKey = `copiloto_portada_cache_${user?.id || "guest"}`;
  const posKey = `copiloto_bubble_pos_${user?.id || "guest"}`;

  const crearBienvenida = useCallback(
    (): ChatItem => ({
      id: "welcome",
      role: "assistant",
      content: `Hola ${nombreCorto}, soy tu Copiloto FICCT. Pídeme ver tus pendientes, activar tareas, publicar convocatorias o generar reportes PDF.`,
    }),
    [nombreCorto]
  );

  const [mensajes, setMensajes] = useState<ChatItem[]>(() => [crearBienvenida()]);
  const [hidratado, setHidratado] = useState(false);

  // Posicion de burbuja arrastrable con snap a izquierda o derecha
  const [lado, setLado] = useState<"left" | "right">("right");
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [arrastrando, setArrastrando] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const chatEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  // Hidratar posicion de la burbuja
  useEffect(() => {
    if (typeof window === "undefined") return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const defaultY = Math.max(EDGE_GAP, h - (w < 768 ? 140 : 84));
    let savedSide: "left" | "right" = "right";
    let savedY = defaultY;

    try {
      const raw = localStorage.getItem(posKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.side === "left" || parsed.side === "right") {
          savedSide = parsed.side;
        }
        if (typeof parsed.y === "number") {
          savedY = Math.min(Math.max(EDGE_GAP, parsed.y), h - BUBBLE_SIZE - EDGE_GAP);
        }
      }
    } catch {}

    setLado(savedSide);
    setPos({
      x: savedSide === "left" ? EDGE_GAP : w - BUBBLE_SIZE - EDGE_GAP,
      y: savedY,
    });
  }, [posKey]);

  // Ajustar al redimensionar ventana
  useEffect(() => {
    const onResize = () => {
      setPos((prev) => {
        if (!prev) return prev;
        const w = window.innerWidth;
        const h = window.innerHeight;
        return {
          x: lado === "left" ? EDGE_GAP : w - BUBBLE_SIZE - EDGE_GAP,
          y: Math.min(Math.max(EDGE_GAP, prev.y), h - BUBBLE_SIZE - EDGE_GAP),
        };
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [lado]);

  // Hidratar conversacion + borradores desde sessionStorage al recargar (F5)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const savedCtx = sessionStorage.getItem(ctxKey);
      if (savedCtx) {
        const parsedCtx = JSON.parse(savedCtx);
        if (parsedCtx && typeof parsedCtx === "object") setContextoActivo(parsedCtx);
      }
    } catch {}
    try {
      const savedPortada = sessionStorage.getItem(portadaCacheKey);
      if (savedPortada) {
        const parsedPortada = JSON.parse(savedPortada);
        if (parsedPortada?.dataUrl) setPortadaCache(parsedPortada);
      }
    } catch {}
    try {
      const raw = sessionStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMensajes(parsed);
          setHidratado(true);
          return;
        }
      }
    } catch {}
    setMensajes([crearBienvenida()]);
    setHidratado(true);
  }, [cacheKey, portadaCacheKey, crearBienvenida]);

  const limpiarPortadaCache = useCallback(() => {
    setPortadaCache(null);
    setPortadaEnBarra(null);
    try { sessionStorage.removeItem(portadaCacheKey); } catch {}
  }, [portadaCacheKey]);

  const handlePortadaFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorVoz("Selecciona un archivo de imagen válido.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) return;
      const nextPortada = { dataUrl, name: file.name || "portada.jpg" };
      setPortadaCache(nextPortada);
      setPortadaEnBarra(nextPortada);
      try {
        sessionStorage.setItem(portadaCacheKey, JSON.stringify(nextPortada));
      } catch {}
      setPortadaModalOpen(false);
    };
    reader.readAsDataURL(file);
  };

  // Guardar conversacion + borradores pendientes en sessionStorage
  useEffect(() => {
    if (!hidratado || typeof window === "undefined") return;
    try {
      // Evitar saturar sessionStorage solo si el PDF base64 es muy grande (> 400 KB)
      const paraGuardar = mensajes.slice(-30).map((m) =>
        m.reporte && m.reporte.pdfBase64 && m.reporte.pdfBase64.length > 400000
          ? { ...m, reporte: { ...m.reporte, pdfBase64: "" } }
          : m
      );
      sessionStorage.setItem(cacheKey, JSON.stringify(paraGuardar));
    } catch {}
  }, [mensajes, cacheKey, hidratado]);

  useEffect(() => {
    if (abierto) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [mensajes, abierto, cargando]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Logica de arrastre de la burbuja con snap izquierdo/derecho
  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!pos) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        dragRef.current.moved = true;
        setArrastrando(true);
      }
      if (!dragRef.current.moved) return;

      const w = window.innerWidth;
      const h = window.innerHeight;
      const nextX = Math.min(Math.max(EDGE_GAP, dragRef.current.origX + dx), w - BUBBLE_SIZE - EDGE_GAP);
      const nextY = Math.min(Math.max(EDGE_GAP, dragRef.current.origY + dy), h - BUBBLE_SIZE - EDGE_GAP);
      setPos({ x: nextX, y: nextY });
    };

    const onUp = () => {
      if (!dragRef.current.active) return;
      const wasMoved = dragRef.current.moved;
      dragRef.current.active = false;
      setArrastrando(false);

      if (!wasMoved) {
        setAbierto((prev) => !prev);
        return;
      }

      setPos((curr) => {
        if (!curr) return curr;
        const w = window.innerWidth;
        const h = window.innerHeight;
        const centerX = curr.x + BUBBLE_SIZE / 2;
        const nuevoLado: "left" | "right" = centerX < w / 2 ? "left" : "right";
        const snappedX = nuevoLado === "left" ? EDGE_GAP : w - BUBBLE_SIZE - EDGE_GAP;
        const clampedY = Math.min(Math.max(EDGE_GAP, curr.y), h - BUBBLE_SIZE - EDGE_GAP);
        setLado(nuevoLado);
        try {
          localStorage.setItem(posKey, JSON.stringify({ side: nuevoLado, y: clampedY }));
        } catch {}
        return { x: snappedX, y: clampedY };
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [posKey]);

  const enviarMensaje = useCallback(
    async (textoAEnviar?: string) => {
      const texto = (textoAEnviar ?? input).trim();
      if (!texto || cargando) return;

      const adjunta = portadaEnBarra;
      const userMsg: ChatItem = {
        id: `u-${Date.now()}`,
        role: "user",
        content: texto,
        imagenPreview: adjunta?.dataUrl,
        imagenNombre: adjunta?.name,
      };

      const historialParaApi: CopilotoChatMessage[] = mensajes
        .filter((m) => m.id !== "welcome")
        .slice(-8)
        .map((m) => ({
          remitente: m.role === "user" ? "USER" : "COPILOTO",
          texto: m.content,
        }));

      setMensajes((prev) => [...prev, userMsg]);
      if (!textoAEnviar) setInput("");
      if (adjunta) setPortadaEnBarra(null);
      setCargando(true);
      setErrorVoz(null);

      try {
        const resp = await copilotoAPI.chat({
          mensaje: texto,
          historial: historialParaApi,
          rutaActual: pathname,
          draftConvocatoria: draftConvocatoria || undefined,
          contextoActivo: contextoActivo || undefined,
          tienePortadaAdjunta: Boolean(adjunta),
          nombrePortadaAdjunta: adjunta?.name || undefined,
        });

        if (resp.contextoActivo && typeof resp.contextoActivo === "object") {
          setContextoActivo(resp.contextoActivo);
          try { sessionStorage.setItem(ctxKey, JSON.stringify(resp.contextoActivo)); } catch {}
        }

        if (resp.confirmacionPendiente?.tipoAccion === "CREAR_CONVOCATORIA" && resp.confirmacionPendiente.datosConvocatoria) {
          const nextDraft = resp.confirmacionPendiente.datosConvocatoria;
          setDraftConvocatoria(nextDraft);
          try { sessionStorage.setItem(draftKey, JSON.stringify(nextDraft)); } catch {}
        }

        const botMsg: ChatItem = {
          id: `b-${Date.now()}`,
          role: "assistant",
          content: resp.mensaje,
          opciones:
            resp.opciones && resp.opciones.length > 0 ? resp.opciones : undefined,
          confirmacion: resp.confirmacionPendiente || null,
          confirmacionResuelta: false,
          reporte: resp.reporteGenerado || null,
        };
        setMensajes((prev) => {
          const base = resp.confirmacionPendiente?.tipoAccion === "CREAR_CONVOCATORIA"
            ? prev.map((m) => (m.confirmacion?.tipoAccion === "CREAR_CONVOCATORIA" ? { ...m, confirmacionResuelta: true } : m))
            : prev;
          return [...base, botMsg];
        });
        leerEnVozAlta(resp.mensaje);

        if (resp.accion === "NAVEGAR" && resp.rutaDestino) {
          const destino = resp.rutaDestino;
          setTimeout(() => {
            router.push(destino);
            setAbierto(false);
          }, 550);
        } else if (resp.accion === "ABRIR_AGENTE_CONVOCATORIA") {
          setTimeout(() => {
            setAbierto(false);
            setTransicionandoAgente(true);
            setTimeout(() => {
              setTransicionandoAgente(false);
              setAgenteConvocatoriaAbierto(true);
            }, 950);
          }, 450);
        }
      } catch (err: any) {
        setMensajes((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content:
              err?.message ||
              "No pude procesar tu solicitud en este momento. Intenta nuevamente.",
          },
        ]);
      } finally {
        setCargando(false);
      }
    },
    [input, cargando, mensajes, pathname, router, draftConvocatoria, draftKey]
  );

  const descargarPdfBase64 = (rep: CopilotoReporteGenerado) => {
    if (!rep.pdfBase64) {
      router.push(rep.rutaReportes);
      setAbierto(false);
      return;
    }
    try {
      const byteChars = atob(rep.pdfBase64);
      const byteNumbers = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteNumbers[i] = byteChars.charCodeAt(i);
      }
      const isCsv = (rep.nombreArchivo || "").toLowerCase().endsWith(".csv");
      const blob = new Blob([new Uint8Array(byteNumbers)], {
        type: isCsv ? "text/csv;charset=utf-8" : "application/pdf",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = rep.nombreArchivo || "reporte_ficct.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setErrorVoz("No se pudo descargar el PDF generado.");
    }
  };

  const confirmarAccion = async (
    msgId: string,
    conf: CopilotoConfirmacionPendiente,
    estadoOverride?: "PUBLICADA" | "BORRADOR"
  ) => {
    if (cargando) return;
    const idsSeleccionados = conf.items
      ? conf.items.filter((i) => i.seleccionado).map((i) => i.id)
      : undefined;

    if (conf.items && conf.items.length > 0 && (!idsSeleccionados || idsSeleccionados.length === 0)) {
      setErrorVoz("Selecciona al menos una actividad para aplicar el cambio.");
      return;
    }

    setCargando(true);
    setErrorVoz(null);
    try {
      let datosConvocatoriaFinal = conf.datosConvocatoria ? { ...conf.datosConvocatoria } : null;
      if (
        (conf.tipoAccion === "CREAR_CONVOCATORIA" || conf.tipoAccion === "EDITAR_CONVOCATORIA") &&
        datosConvocatoriaFinal
      ) {
        if (estadoOverride) {
          datosConvocatoriaFinal.estado = estadoOverride;
          datosConvocatoriaFinal.estadoDestino = estadoOverride;
        }
        if (portadaCache?.dataUrl) {
          const blob = await (await fetch(portadaCache.dataUrl)).blob();
          const uploaded = await copilotoAPI.subirImagen(blob, portadaCache.name || "portada.jpg");
          if (uploaded?.url) {
            datosConvocatoriaFinal.imagenPortada = uploaded.url;
          }
        }
      }

      setMensajes((prev) =>
        prev.map((m) =>
          m.id === msgId ? { ...m, confirmacionResuelta: true } : m
        )
      );

      const resp = await copilotoAPI.confirmar({
        tipoAccion: conf.tipoAccion,
        targetId: conf.targetId,
        targetIds: idsSeleccionados,
        valorTexto: conf.valorTexto,
        habilitada: conf.habilitada,
        fechaHabilitacion: conf.fechaHabilitacion || null,
        fechaEntrega: conf.fechaEntrega || null,
        fechaCorte: conf.fechaCorte || null,
        datosConvocatoria: datosConvocatoriaFinal,
        contextoActivo: contextoActivo || undefined,
      });
      if (resp.contextoActivo && typeof resp.contextoActivo === "object") {
        setContextoActivo(resp.contextoActivo);
        try { sessionStorage.setItem(ctxKey, JSON.stringify(resp.contextoActivo)); } catch {}
      }
      if (conf.tipoAccion === "CREAR_CONVOCATORIA" || conf.tipoAccion === "EDITAR_CONVOCATORIA") {
        setDraftConvocatoria(null);
        try { sessionStorage.removeItem(draftKey); } catch {}
        limpiarPortadaCache();
      }
      setMensajes((prev) => [
        ...prev,
        {
          id: `conf-${Date.now()}`,
          role: "assistant",
          content: resp.mensaje,
        },
      ]);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("ficct:copiloto-confirmed", { detail: { tipoAccion: conf.tipoAccion } }));
      }
      router.refresh();
    } catch (err: any) {
      setMensajes((prev) => [
        ...prev,
        {
          id: `cerr-${Date.now()}`,
          role: "assistant",
          content: err?.message || "No se pudo ejecutar la confirmación.",
        },
      ]);
    } finally {
      setCargando(false);
    }
  };

  const actualizarConfirmacion = (
    msgId: string,
    patch: Partial<CopilotoConfirmacionPendiente>
  ) => {
    setMensajes((prev) =>
      prev.map((m) =>
        m.id === msgId && m.confirmacion
          ? { ...m, confirmacion: { ...m.confirmacion, ...patch } }
          : m
      )
    );
  };

  const toggleItemConfirmacion = (msgId: string, itemId: number) => {
    setMensajes((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.confirmacion?.items) return m;
        return {
          ...m,
          confirmacion: {
            ...m.confirmacion,
            items: m.confirmacion.items.map((it) =>
              it.id === itemId ? { ...it, seleccionado: !it.seleccionado } : it
            ),
          },
        };
      })
    );
  };

  const cancelarAccion = (msgId: string) => {
    setDraftConvocatoria(null);
    try { sessionStorage.removeItem(draftKey); } catch {}
    limpiarPortadaCache();
    setMensajes((prev) => [
      ...prev.map((m) =>
        m.id === msgId ? { ...m, confirmacionResuelta: true } : m
      ),
      {
        id: `canc-${Date.now()}`,
        role: "assistant",
        content: "Acción cancelada. No se realizó ningún cambio.",
      },
    ]);
  };

  const leerEnVozAlta = useCallback((texto: string) => {
    if (!vozActiva || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const limpio = texto.replace(/[*_`#]/g, "").slice(0, 420);
      const utter = new SpeechSynthesisUtterance(limpio);
      utter.lang = "es-ES";
      const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("es"));
      if (vozPerfil === "mujer") {
        utter.pitch = 1.15;
        utter.rate = 1.05;
        const fem = voices.find((v) => /female|mujer|helena|sabina|sofia|dalia|laura|monica/i.test(v.name));
        if (fem) utter.voice = fem;
      } else if (vozPerfil === "grave") {
        utter.pitch = 0.82;
        utter.rate = 0.98;
        const masc = voices.find((v) => /male|hombre|pablo|jorge|raul|diego/i.test(v.name));
        if (masc) utter.voice = masc;
      } else if (vozPerfil === "rapida") {
        utter.pitch = 1.0;
        utter.rate = 1.22;
      } else {
        utter.pitch = 1.0;
        utter.rate = 1.05;
        if (voices[0]) utter.voice = voices[0];
      }
      window.speechSynthesis.speak(utter);
    } catch {}
  }, [vozActiva, vozPerfil]);

  const toggleMicrofono = async () => {
    setErrorVoz(null);

    if (escuchando && mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
      setEscuchando(false);
      return;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErrorVoz("Tu navegador no permite grabación de audio.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setEscuchando(false);
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 500) {
          setErrorVoz("Audio demasiado corto. Mantén presionado o habla un segundo más.");
          return;
        }
        try {
          setTranscribiendo(true);
          const { texto } = await copilotoAPI.transcribirAudio(blob);
          if (texto) {
            setInput(texto);
            await enviarMensaje(texto);
          } else {
            setErrorVoz("No se detectó voz clara. Intenta nuevamente.");
          }
        } catch (err: any) {
          setErrorVoz(err?.message || "No se pudo transcribir el audio.");
        } finally {
          setTranscribiendo(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setEscuchando(true);
    } catch {
      setEscuchando(false);
      setErrorVoz("Permiso de micrófono denegado o dispositivo no disponible.");
    }
  };

  const reiniciarChat = () => {
    const welcome = [crearBienvenida()];
    setMensajes(welcome);
    setDraftConvocatoria(null);
    setContextoActivo(null);
    limpiarPortadaCache();
    setErrorVoz(null);
    try {
      sessionStorage.removeItem(cacheKey);
      sessionStorage.removeItem(draftKey);
      sessionStorage.removeItem(ctxKey);
    } catch {}
  };

  const renderizarTextoFormateado = (texto: string) => {
    if (!texto) return null;
    const partes = texto.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return partes.map((parte, idx) => {
      if (parte.startsWith("**") && parte.endsWith("**") && parte.length > 4) {
        return (
          <strong key={idx} className="font-bold">
            {parte.slice(2, -2)}
          </strong>
        );
      }
      if (parte.startsWith("*") && parte.endsWith("*") && parte.length > 2) {
        return (
          <strong key={idx} className="font-semibold">
            {parte.slice(1, -1)}
          </strong>
        );
      }
      return <React.Fragment key={idx}>{parte}</React.Fragment>;
    });
  };

  const sugerencias =
    SUGERENCIAS_POR_ROL[rol] || SUGERENCIAS_POR_ROL.ESTUDIANTE;

  return (
    <>
      {/* Burbuja Flotante Arrastrable (Solo icono de robot, snap izquierda/derecha, toggle abrir/cerrar) */}
      {pos && (
        <button
          type="button"
          onPointerDown={handlePointerDown}
          aria-label={abierto ? "Ocultar Copiloto" : "Abrir Copiloto"}
          style={{
            left: `${pos.x}px`,
            top: `${pos.y}px`,
            touchAction: "none",
          }}
          className={`fixed z-40 w-14 h-14 rounded-full flex items-center justify-center bg-gradient-to-br from-accent via-accent to-blue-600 text-white shadow-xl shadow-accent/35 hover:shadow-2xl hover:scale-105 active:scale-95 border border-white/25 select-none cursor-grab active:cursor-grabbing ${
            arrastrando ? "" : "transition-all duration-300 ease-out"
          }`}
        >
          <Bot className="w-6 h-6 text-white pointer-events-none" />
          <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-accent animate-pulse pointer-events-none" />
        </button>
      )}

      {/* Ventana de Chat alineada al lado donde se anclo la burbuja */}
      {abierto && (
        <div
          className={`fixed bottom-20 md:bottom-24 z-40 w-[calc(100vw-2rem)] sm:w-[400px] h-[520px] max-h-[calc(100vh-8rem)] flex flex-col rounded-3xl bg-surface/95 backdrop-blur-2xl border border-line/80 shadow-2xl shadow-black/25 overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200 ${
            lado === "left" ? "left-4 md:left-6" : "right-4 md:right-6"
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3.5 bg-gradient-to-r from-accent/15 via-blue-500/10 to-transparent border-b border-line/70">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-accent to-blue-600 flex items-center justify-center text-white shadow-md shadow-accent/25">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink leading-tight">
                  Copiloto FICCT
                </h3>
                <p className="text-[11px] text-ink-faint flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {rol} · Borrador guardado en sesión
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {vozActiva && (
                <select
                  value={vozPerfil}
                  onChange={(e) => {
                    const val = e.target.value;
                    setVozPerfil(val);
                    try { localStorage.setItem("copiloto_voice_profile", val); } catch {}
                  }}
                  title="Cambiar voz del Copiloto"
                  className="bg-surface-alt border border-line rounded-lg px-1.5 py-1 text-[10.5px] font-semibold text-ink outline-none"
                >
                  <option value="natural">Voz: Natural</option>
                  <option value="mujer">Voz: Mujer</option>
                  <option value="grave">Voz: Grave</option>
                  <option value="rapida">Voz: Rápida</option>
                </select>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = !vozActiva;
                  setVozActiva(next);
                  try { localStorage.setItem("copiloto_voice_enabled", String(next)); } catch {}
                  if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
                    window.speechSynthesis.cancel();
                  }
                }}
                title={vozActiva ? "Desactivar voz del agente" : "Activar voz del agente"}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  vozActiva
                    ? "text-accent bg-accent/15"
                    : "text-ink-faint hover:text-ink hover:bg-surface-hover"
                }`}
              >
                {vozActiva ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={reiniciarChat}
                title="Limpiar conversación"
                className="p-2 rounded-xl text-ink-faint hover:text-ink hover:bg-surface-hover transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                title="Ocultar chat"
                className="p-2 rounded-xl text-ink-faint hover:text-ink hover:bg-surface-hover transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mensajes */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5 scroll-smooth">
            {mensajes.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`group relative max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed shadow-sm whitespace-pre-line select-text ${
                    msg.role === "user"
                      ? "bg-accent text-white rounded-br-md"
                      : "bg-surface-alt/90 text-ink border border-line/70 rounded-bl-md"
                  }`}
                >
                  {msg.imagenPreview && (
                    <img
                      src={msg.imagenPreview}
                      alt={msg.imagenNombre || "Portada adjunta"}
                      className="mb-2 max-h-36 w-full rounded-xl object-cover border border-white/20"
                    />
                  )}
                  {renderizarTextoFormateado(msg.content)}
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(msg.content)}
                    title="Copiar mensaje"
                    className={`mt-1 flex items-center gap-1 text-[10px] opacity-60 hover:opacity-100 transition-opacity cursor-pointer ${
                      msg.role === "user" ? "text-white/90 ml-auto" : "text-ink-faint"
                    }`}
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copiar</span>
                  </button>
                </div>

                {/* Tarjetas interactivas de Aulas / Navegacion */}
                {msg.opciones && msg.opciones.length > 0 && (
                  <div className="w-full mt-2 space-y-1.5">
                    {msg.opciones.map((op, idx) => (
                      <button
                        key={`${op.ruta}-${idx}`}
                        type="button"
                        onClick={() => {
                          router.push(op.ruta);
                          setAbierto(false);
                        }}
                        className="w-full text-left group flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-surface hover:bg-accent/5 border border-line hover:border-accent/40 transition-all shadow-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <Compass className="w-3.5 h-3.5 text-accent shrink-0" />
                            <p className="text-xs font-bold text-ink truncate group-hover:text-accent transition-colors">
                              {op.titulo}
                            </p>
                          </div>
                          {op.subtitulo && (
                            <p className="text-[11px] text-ink-faint truncate pl-5">
                              {op.subtitulo}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {op.badge && !op.badge.startsWith("0 ") ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                              <Clock className="w-2.5 h-2.5" />
                              {op.badge}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              Al día
                            </span>
                          )}
                          <ArrowRight className="w-3.5 h-3.5 text-ink-faint group-hover:text-accent group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Tarjeta de Confirmacion Human-in-the-Loop */}
                {msg.confirmacion && !msg.confirmacionResuelta && (
                  <div className="w-full mt-2 rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>{msg.confirmacion.titulo}</span>
                    </div>
                    {msg.confirmacion.detalle && (
                      <p className="text-[11px] text-ink-faint">
                        {msg.confirmacion.detalle}
                      </p>
                    )}

                    {/* Tarjeta progresiva de creación/edición de convocatoria (precarga por dictado/texto) */}
                    {(msg.confirmacion.tipoAccion === "CREAR_CONVOCATORIA" || msg.confirmacion.tipoAccion === "EDITAR_CONVOCATORIA") && msg.confirmacion.datosConvocatoria && (
                      <div className="space-y-2 pt-1.5 border-t border-amber-500/20">
                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="col-span-2 flex flex-col gap-0.5 text-[10.5px] text-ink-faint">
                            <span>Título</span>
                            <input
                              type="text"
                              value={msg.confirmacion.datosConvocatoria.titulo || ""}
                              onChange={(e) => {
                                const next = { ...msg.confirmacion!.datosConvocatoria, titulo: e.target.value };
                                setDraftConvocatoria(next);
                                actualizarConfirmacion(msg.id, { datosConvocatoria: next });
                              }}
                              placeholder="Pendiente de dictar..."
                              className="bg-surface border border-line rounded-lg px-2 py-1 text-[11px] text-ink"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5 text-[10.5px] text-ink-faint">
                            <span>Tipo</span>
                            <select
                              value={msg.confirmacion.datosConvocatoria.tipo || "FERIA"}
                              onChange={(e) => {
                                const next = { ...msg.confirmacion!.datosConvocatoria, tipo: e.target.value };
                                setDraftConvocatoria(next);
                                actualizarConfirmacion(msg.id, { datosConvocatoria: next });
                              }}
                              className="bg-surface border border-line rounded-lg px-2 py-1 text-[11px] text-ink"
                            >
                              <option value="FERIA">FERIA</option>
                              <option value="HACKATHON">HACKATHON</option>
                              <option value="CONCURSO">CONCURSO</option>
                              <option value="INVESTIGACION">INVESTIGACION</option>
                            </select>
                          </label>
                          <label className="flex flex-col gap-0.5 text-[10.5px] text-ink-faint">
                            <span>Modalidad</span>
                            <select
                              value={msg.confirmacion.datosConvocatoria.modalidadInscripcion || "GRUPAL"}
                              onChange={(e) => {
                                const next = { ...msg.confirmacion!.datosConvocatoria, modalidadInscripcion: e.target.value };
                                setDraftConvocatoria(next);
                                actualizarConfirmacion(msg.id, { datosConvocatoria: next });
                              }}
                              className="bg-surface border border-line rounded-lg px-2 py-1 text-[11px] text-ink"
                            >
                              <option value="GRUPAL">GRUPAL</option>
                              <option value="INDIVIDUAL">INDIVIDUAL</option>
                            </select>
                          </label>
                          <label className="flex flex-col gap-0.5 text-[10.5px] text-ink-faint">
                            <span>Fecha de cierre</span>
                            <input
                              type="date"
                              value={(msg.confirmacion.datosConvocatoria.fechaCierre || "").slice(0, 10)}
                              onChange={(e) => {
                                const next = { ...msg.confirmacion!.datosConvocatoria, fechaCierre: e.target.value };
                                setDraftConvocatoria(next);
                                actualizarConfirmacion(msg.id, { datosConvocatoria: next });
                              }}
                              className="bg-surface border border-line rounded-lg px-2 py-1 text-[11px] text-ink"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5 text-[10.5px] text-ink-faint">
                            <span>Cupos / Equipos</span>
                            <input
                              type="text"
                              value={msg.confirmacion.datosConvocatoria.tamanoEquipo || ""}
                              onChange={(e) => {
                                const next = { ...msg.confirmacion!.datosConvocatoria, tamanoEquipo: e.target.value };
                                setDraftConvocatoria(next);
                                actualizarConfirmacion(msg.id, { datosConvocatoria: next });
                              }}
                              placeholder="Ej. 30 equipos"
                              className="bg-surface border border-line rounded-lg px-2 py-1 text-[11px] text-ink"
                            />
                          </label>
                          <label className="col-span-2 flex flex-col gap-0.5 text-[10.5px] text-ink-faint">
                            <span>Descripción</span>
                            <textarea
                              rows={2}
                              value={msg.confirmacion.datosConvocatoria.descripcion || ""}
                              onChange={(e) => {
                                const next = { ...msg.confirmacion!.datosConvocatoria, descripcion: e.target.value };
                                setDraftConvocatoria(next);
                                actualizarConfirmacion(msg.id, { datosConvocatoria: next });
                              }}
                              placeholder="Detalles o temática..."
                              className="bg-surface border border-line rounded-lg px-2 py-1 text-[11px] text-ink resize-none"
                            />
                          </label>
                          <div className="col-span-2 flex flex-col gap-1 text-[10.5px] text-ink-faint">
                            <span>Portada (en caché hasta guardar)</span>
                            <button
                              type="button"
                              onClick={() => setPortadaModalOpen(true)}
                              className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-surface border border-dashed border-amber-500/40 hover:border-amber-500 text-left transition-colors"
                            >
                              {portadaCache?.dataUrl || msg.confirmacion.datosConvocatoria.imagenPortada ? (
                                <img
                                  src={portadaCache?.dataUrl || msg.confirmacion.datosConvocatoria.imagenPortada}
                                  alt="Portada"
                                  className="w-12 h-9 rounded-lg object-cover border border-line shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-9 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
                                  <Camera className="w-4 h-4" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-semibold text-ink truncate">
                                  {portadaCache?.name || (msg.confirmacion.datosConvocatoria.imagenPortada ? "Portada actual" : "Agregar foto de portada")}
                                </p>
                                <p className="text-[10px] text-ink-faint">
                                  Toca para abrir Cámara o Galería
                                </p>
                              </div>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Mini-formulario editable de 3 fechas (Tareas o Plantillas) */}
                    {(msg.confirmacion.tipoAccion === "GESTIONAR_TAREA" ||
                      msg.confirmacion.tipoAccion ===
                        "GESTIONAR_PLANTILLA_TAREA") && (
                      <div className="space-y-2 pt-1 border-t border-amber-500/20">
                        <label className="flex items-center justify-between text-[11px] font-semibold text-ink">
                          <span>Estado de la tarea</span>
                          <button
                            type="button"
                            onClick={() =>
                              actualizarConfirmacion(msg.id, {
                                habilitada: !msg.confirmacion?.habilitada,
                              })
                            }
                            className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold transition-colors ${
                              msg.confirmacion.habilitada
                                ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                                : "bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30"
                            }`}
                          >
                            {msg.confirmacion.habilitada
                              ? "Habilitada"
                              : "Deshabilitada"}
                          </button>
                        </label>
                        <div className="grid grid-cols-1 gap-1.5">
                          <label className="flex flex-col gap-0.5 text-[10.5px] text-ink-faint">
                            <span>Fecha de apertura / habilitación</span>
                            <input
                              type="datetime-local"
                              value={msg.confirmacion.fechaHabilitacion || ""}
                              onChange={(e) =>
                                actualizarConfirmacion(msg.id, {
                                  fechaHabilitacion: e.target.value,
                                })
                              }
                              className="bg-surface border border-line rounded-lg px-2 py-1 text-[11px] text-ink"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5 text-[10.5px] text-ink-faint">
                            <span>Fecha límite de entrega</span>
                            <input
                              type="datetime-local"
                              value={msg.confirmacion.fechaEntrega || ""}
                              onChange={(e) =>
                                actualizarConfirmacion(msg.id, {
                                  fechaEntrega: e.target.value,
                                })
                              }
                              className="bg-surface border border-line rounded-lg px-2 py-1 text-[11px] text-ink"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5 text-[10.5px] text-ink-faint">
                            <span>Fecha de cierre / corte</span>
                            <input
                              type="datetime-local"
                              value={msg.confirmacion.fechaCorte || ""}
                              onChange={(e) =>
                                actualizarConfirmacion(msg.id, {
                                  fechaCorte: e.target.value,
                                })
                              }
                              className="bg-surface border border-line rounded-lg px-2 py-1 text-[11px] text-ink"
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    {/* Lista con checkboxes para acciones en lote */}
                    {msg.confirmacion.items &&
                      msg.confirmacion.items.length > 0 && (
                        <div className="space-y-1.5 pt-1 border-t border-amber-500/20 max-h-40 overflow-y-auto">
                          {msg.confirmacion.items.map((item) => (
                            <label
                              key={item.id}
                              className="flex items-start gap-2 p-2 rounded-xl bg-surface/90 border border-line cursor-pointer hover:border-amber-500/40"
                            >
                              <input
                                type="checkbox"
                                checked={item.seleccionado}
                                onChange={() =>
                                  toggleItemConfirmacion(msg.id, item.id)
                                }
                                className="mt-0.5 accent-amber-500"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-[11.5px] font-bold text-ink truncate">
                                  {item.titulo}
                                </p>
                                <p className="text-[10.5px] text-ink-faint truncate">
                                  {item.subtitulo}
                                </p>
                              </div>
                            </label>
                          ))}
                        </div>
                      )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {(msg.confirmacion.tipoAccion === "CREAR_CONVOCATORIA" ||
                        msg.confirmacion.tipoAccion === "EDITAR_CONVOCATORIA") ? (
                        <>
                          <button
                            type="button"
                            disabled={cargando}
                            onClick={() =>
                              confirmarAccion(msg.id, msg.confirmacion!, "PUBLICADA")
                            }
                            className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-amber-500 text-white hover:bg-amber-600 transition-colors disabled:opacity-50"
                          >
                            Confirmar y Publicar
                          </button>
                          <button
                            type="button"
                            disabled={cargando}
                            onClick={() =>
                              confirmarAccion(msg.id, msg.confirmacion!, "BORRADOR")
                            }
                            className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-surface border border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition-colors disabled:opacity-50"
                          >
                            Guardar Borrador
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={cargando}
                          onClick={() =>
                            confirmarAccion(msg.id, msg.confirmacion!)
                          }
                          className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-amber-500 text-white hover:bg-amber-600 transition-colors disabled:opacity-50"
                        >
                          Aceptar y Guardar
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={cargando}
                        onClick={() => cancelarAccion(msg.id)}
                        className="px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-surface border border-line text-ink-soft hover:bg-surface-hover transition-colors"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                {/* Tarjeta de Reporte PDF generado directo en el chat */}
                {msg.reporte && (
                  <div className="w-full mt-2 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-3 space-y-2.5">
                    <div className="flex items-start gap-2">
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-ink truncate">
                          {msg.reporte.titulo}
                        </p>
                        <p className="text-[11px] text-ink-faint">
                          {msg.reporte.resumen}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => descargarPdfBase64(msg.reporte!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {msg.reporte.pdfBase64 ? "Descargar PDF" : "Abrir en Reportes"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          router.push(msg.reporte!.rutaReportes);
                          setAbierto(false);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-surface border border-line text-ink hover:border-accent/40 transition-colors"
                      >
                        Ver tabla en Reportes
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {cargando && (
              <div className="flex items-start">
                <div className="bg-surface-alt/90 border border-line/70 rounded-2xl rounded-bl-md px-3.5 py-2.5 flex items-center gap-2 text-xs text-ink-faint">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                  <span>Consultando...</span>
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Sugerencias rápidas */}
          {mensajes.length <= 2 && !cargando && (
            <div className="px-4 pb-2 flex flex-wrap gap-1.5">
              {sugerencias.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => enviarMensaje(sug)}
                  className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-surface-alt hover:bg-accent/10 text-ink-soft hover:text-accent border border-line/80 hover:border-accent/30 transition-colors"
                >
                  {sug}
                </button>
              ))}
            </div>
          )}

          {/* Chip de portada en barra lista para enviar con el siguiente mensaje */}
          {portadaEnBarra && (
            <div className="mx-4 mb-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={portadaEnBarra.dataUrl}
                  alt="Portada en caché"
                  className="w-7 h-7 rounded-lg object-cover border border-line shrink-0"
                />
                <span className="text-[11px] font-medium text-ink truncate">
                  Portada lista: {portadaEnBarra.name}
                </span>
              </div>
              <button
                type="button"
                onClick={limpiarPortadaCache}
                className="text-rose-500 hover:text-rose-600 p-1"
                title="Quitar portada"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Error de voz o validacion */}
          {errorVoz && (
            <div className="mx-4 mb-1.5 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-[11px] text-rose-500 font-medium">
              {errorVoz}
            </div>
          )}

          {/* Inputs ocultos de camara y galeria */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePortadaFileChange}
            className="hidden"
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            onChange={handlePortadaFileChange}
            className="hidden"
          />

          {/* Input + Camara + Microfono + Enviar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              enviarMensaje();
            }}
            className="p-3 border-t border-line/70 bg-surface/80 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={() => setPortadaModalOpen(true)}
              disabled={cargando}
              title="Adjuntar portada (Cámara / Galería)"
              className={`p-2.5 rounded-xl transition-all shrink-0 cursor-pointer border ${
                portadaEnBarra
                  ? "bg-amber-500/15 text-amber-600 border-amber-500/40"
                  : "bg-surface-alt text-ink-faint hover:text-accent hover:bg-accent/10 border-line/70"
              }`}
            >
              <Camera className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleMicrofono}
              disabled={cargando || transcribiendo}
              title={escuchando ? "Detener y transcribir" : "Hablar por micrófono (compatible con Brave/Chrome/Edge)"}
              className={`p-2.5 rounded-xl transition-all shrink-0 cursor-pointer ${
                escuchando
                  ? "bg-rose-500 text-white shadow-lg shadow-rose-500/30 animate-pulse"
                  : transcribiendo
                  ? "bg-accent/15 text-accent border border-accent/30"
                  : "bg-surface-alt text-ink-faint hover:text-accent hover:bg-accent/10 border border-line/70"
              }`}
            >
              {transcribiendo ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : escuchando ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                escuchando
                  ? "Grabando audio... vuelve a tocar para enviar"
                  : transcribiendo
                  ? "Procesando audio..."
                  : "Escribe o usa el micrófono..."
              }
              disabled={cargando || transcribiendo}
              className="flex-1 bg-surface-alt/80 border border-line/80 focus:border-accent/60 rounded-xl px-3 py-2 text-xs text-ink placeholder:text-ink-faint focus:outline-none transition-colors"
            />

            <button
              type="submit"
              disabled={!input.trim() || cargando}
              className="p-2.5 rounded-xl bg-accent text-white hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all shrink-0 shadow-sm"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Submodal Camara / Galeria para Portada */}
      {portadaModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-xs rounded-2xl bg-surface border border-line shadow-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-ink">Portada de Convocatoria</h4>
              <button
                type="button"
                onClick={() => setPortadaModalOpen(false)}
                className="p-1 rounded-lg text-ink-faint hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-ink-faint">
              La imagen se guarda en caché local hasta que publiques o guardes el borrador.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-accent/10 hover:bg-accent/20 text-accent font-semibold text-xs border border-accent/20 transition-colors"
              >
                <Camera className="w-4 h-4" />
                Abrir Cámara
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-surface-alt hover:bg-surface-hover text-ink font-semibold text-xs border border-line transition-colors"
              >
                <ImagePlus className="w-4 h-4" />
                Abrir Galería
              </button>
              {portadaCache && (
                <button
                  type="button"
                  onClick={() => {
                    limpiarPortadaCache();
                    setPortadaModalOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 font-semibold text-xs transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  Quitar portada en caché
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Elegante de Transicion al Agente de Convocatorias */}
      {transicionandoAgente && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-md animate-in fade-in duration-200 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-surface/95 border border-line/80 shadow-2xl p-6 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-accent to-blue-600 flex items-center justify-center text-white shadow-lg shadow-accent/30 animate-pulse">
              <Sparkles className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-ink">
                Transfiriendo al Agente IA
              </h3>
              <p className="text-xs text-ink-faint">
                Abriendo el asistente especializado para crear tu convocatoria...
              </p>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-alt overflow-hidden">
              <div className="h-full bg-gradient-to-r from-accent to-blue-500 animate-pulse w-full rounded-full" />
            </div>
          </div>
        </div>
      )}

      {/* Modal Agente de Convocatorias invocado por Handoff */}
      {agenteConvocatoriaAbierto && (
        <AgenteConvocatoriaModal
          isOpen={agenteConvocatoriaAbierto}
          onClose={() => setAgenteConvocatoriaAbierto(false)}
          estadoFormulario={{
            tipo: "FERIA",
            modalidadInscripcion: "GRUPAL",
            titulo: "",
            descripcion: "",
            fechaFinInscripcion: "",
            cuposMinEquipo: 1,
            cuposMaxEquipo: 5,
            requisitos: [],
            selectedDocenteIds: [],
          }}
          onAplicarBorrador={() => {
            setAgenteConvocatoriaAbierto(false);
            router.push("/dashboard/convocatorias");
          }}
        />
      )}
    </>
  );
}
