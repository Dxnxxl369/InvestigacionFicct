"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  Command,
  Sparkles,
  Mic,
  MicOff,
  Loader2,
  ArrowRight,
  X,
  CheckCircle2,
  ShieldCheck,
  Volume2,
  VolumeX,
  CornerDownLeft,
} from "lucide-react";
import {
  copilotoAPI,
  CopilotoConfirmacionPendiente,
  CopilotoOpcionNavegacion,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function CopilotoCommandPalette() {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const [abierto, setAbierto] = useState(false);
  const [query, setQuery] = useState("");
  const [cargando, setCargando] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [transcribiendo, setTranscribiendo] = useState(false);
  const [vozActiva, setVozActiva] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [respuesta, setRespuesta] = useState<string | null>(null);
  const [opciones, setOpciones] = useState<CopilotoOpcionNavegacion[]>([]);
  const [confirmacion, setConfirmacion] =
    useState<CopilotoConfirmacionPendiente | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Atajo global Ctrl+K / Cmd+K y Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAbierto((prev) => !prev);
      } else if (e.key === "Escape" && abierto) {
        setAbierto(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [abierto]);

  useEffect(() => {
    if (abierto) {
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [abierto]);

  // Acciones contextuales según la pantalla actual y rol (Heurística de Reconocimiento)
  const accionesContextuales = useMemo(() => {
    const rol = user?.rol || "ESTUDIANTE";
    if (pathname.match(/^\/dashboard\/convocatorias\/\d+/)) {
      if (rol === "ADMIN" || rol === "DOCENTE") {
        return [
          "Quién falta entregar aquí",
          "Marcar entrega final para Biblioteca",
          "Ver entregas por calificar",
          "Exportar notas en CSV",
        ];
      }
      return ["Mis tareas pendientes", "Ver mi estado en esta aula", "Ir a Biblioteca"];
    }
    if (pathname.startsWith("/dashboard/plantillas")) {
      return [
        "Ver orden de plantillas en Ferias",
        "Listar plantillas disponibles",
        "Ir a convocatorias",
      ];
    }
    if (pathname.startsWith("/dashboard/biblioteca")) {
      return [
        "Buscar proyectos de inteligencia artificial",
        "Buscar proyectos de Feria",
        "Ir a mis áreas",
      ];
    }
    if (rol === "ADMIN") {
      return [
        "Pendientes por revisar",
        "Listar ferias publicadas",
        "Buscar proyectos en Biblioteca",
        "Ir a reportes",
      ];
    }
    if (rol === "DOCENTE") {
      return [
        "Entregas por calificar",
        "Mis aulas asignadas",
        "Buscar proyectos en Biblioteca",
        "Ir a reportes",
      ];
    }
    if (rol === "JURADO") {
      return ["Proyectos por evaluar", "Ir a evaluaciones", "Ir a Biblioteca"];
    }
    return [
      "Mis tareas pendientes",
      "Ir a mis aulas",
      "Buscar proyectos en Biblioteca",
    ];
  }, [pathname, user?.rol]);

  const leerSiActivo = useCallback(
    (texto: string) => {
      if (!vozActiva || typeof window === "undefined" || !("speechSynthesis" in window))
        return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(
          texto.replace(/[*_`#]/g, "").slice(0, 400)
        );
        utter.lang = "es-ES";
        utter.rate = 1.05;
        window.speechSynthesis.speak(utter);
      } catch {}
    },
    [vozActiva]
  );

  const ejecutarConsulta = useCallback(
    async (textoManual?: string) => {
      const msg = (textoManual ?? query).trim();
      if (!msg || cargando) return;
      setCargando(true);
      setError(null);
      setRespuesta(null);
      setOpciones([]);
      setConfirmacion(null);

      try {
        const resp = await copilotoAPI.chat({
          mensaje: msg,
          historial: [],
          rutaActual: pathname,
        });
        setRespuesta(resp.mensaje);
        setOpciones(resp.opciones || []);
        setConfirmacion(resp.confirmacionPendiente || null);
        leerSiActivo(resp.mensaje);

        if (resp.accion === "NAVEGAR" && resp.rutaDestino) {
          const destino = resp.rutaDestino;
          setTimeout(() => {
            router.push(destino);
            setAbierto(false);
          }, 500);
        }
      } catch (err: any) {
        setError(err?.message || "No se pudo consultar al asistente.");
      } finally {
        setCargando(false);
      }
    },
    [query, cargando, pathname, router, leerSiActivo]
  );

  const confirmarAccion = async () => {
    if (!confirmacion || cargando) return;
    setCargando(true);
    setError(null);
    try {
      const idsSeleccionados = confirmacion.items
        ? confirmacion.items.filter((i) => i.seleccionado).map((i) => i.id)
        : undefined;
      const resp = await copilotoAPI.confirmar({
        tipoAccion: confirmacion.tipoAccion,
        targetId: confirmacion.targetId,
        targetIds: idsSeleccionados,
        valorTexto: confirmacion.valorTexto,
        habilitada: confirmacion.habilitada,
        fechaHabilitacion: confirmacion.fechaHabilitacion || null,
        fechaEntrega: confirmacion.fechaEntrega || null,
        fechaCorte: confirmacion.fechaCorte || null,
      });
      setConfirmacion(null);
      setRespuesta(resp.mensaje);
      leerSiActivo(resp.mensaje);
    } catch (err: any) {
      setError(err?.message || "No se pudo confirmar la acción.");
    } finally {
      setCargando(false);
    }
  };

  const toggleVoz = async () => {
    setError(null);
    if (escuchando && mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
      setEscuchando(false);
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError("Tu navegador no permite grabación de audio.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setEscuchando(false);
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size < 500) {
          setError("Audio demasiado corto.");
          return;
        }
        try {
          setTranscribiendo(true);
          const { texto } = await copilotoAPI.transcribirAudio(blob);
          if (texto) {
            setQuery(texto);
            await ejecutarConsulta(texto);
          } else {
            setError("No se detectó voz clara.");
          }
        } catch (err: any) {
          setError(err?.message || "Error al transcribir audio.");
        } finally {
          setTranscribiendo(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setEscuchando(true);
    } catch {
      setEscuchando(false);
      setError("Permiso de micrófono denegado.");
    }
  };

  if (!user) return null;

  return (
    <>
      {/* Discreto disparador Liquid Glass arriba a la derecha (escritorio) */}
      <button
        type="button"
        onClick={() => setAbierto(true)}
        title="Abrir paleta rápida del Copiloto (Ctrl + K)"
        className="hidden md:inline-flex fixed top-4 right-6 z-40 items-center gap-2 px-3 py-1.5 rounded-full bg-paper-raised/75 backdrop-blur-xl border border-line/80 hover:border-accent/50 text-xs text-ink-soft hover:text-ink shadow-sm transition-all cursor-pointer"
      >
        <Sparkles className="w-3.5 h-3.5 text-accent" />
        <span className="font-medium">Acción rápida</span>
        <kbd className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-paper-sunken border border-line text-[10px] font-semibold text-ink-faint">
          <Command className="w-2.5 h-2.5" />K
        </kbd>
      </button>

      {/* Modal Spotlight Liquid Glass */}
      {abierto && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4 animate-in fade-in-0 duration-150"
          onClick={() => setAbierto(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-paper/90 dark:bg-paper-raised/90 backdrop-blur-2xl border border-line shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
          >
            {/* Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ejecutarConsulta();
              }}
              className="flex items-center gap-2.5 px-4 py-3.5 border-b border-line/70"
            >
              <Sparkles className="w-4 h-4 text-accent shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  escuchando
                    ? "Grabando voz... toca el micrófono para enviar"
                    : transcribiendo
                    ? "Transcribiendo audio..."
                    : "Pide una acción o consulta (ej. 'quién falta entregar', 'buscar IA en biblioteca')..."
                }
                className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
              />
              <button
                type="button"
                onClick={toggleVoz}
                disabled={cargando || transcribiendo}
                title={escuchando ? "Detener grabación" : "Hablar por micrófono"}
                className={`p-2 rounded-xl transition-all cursor-pointer ${
                  escuchando
                    ? "bg-rose-500 text-white animate-pulse"
                    : "text-ink-soft hover:text-accent hover:bg-accent/10"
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
              <button
                type="button"
                onClick={() => setVozActiva((v) => !v)}
                title={vozActiva ? "Silenciar respuesta por voz" : "Leer respuesta en voz alta"}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  vozActiva ? "text-accent bg-accent/10" : "text-ink-faint hover:text-ink"
                }`}
              >
                {vozActiva ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="submit"
                disabled={!query.trim() || cargando}
                className="px-3 py-1.5 rounded-xl bg-accent hover:bg-accent-dark disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                {cargando ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <>
                    <span>Ejecutar</span>
                    <CornerDownLeft className="w-3 h-3" />
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                className="p-1.5 rounded-lg text-ink-faint hover:text-ink cursor-pointer"
                title="Cerrar (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </form>

            {/* Body */}
            <div className="p-4 max-h-[60vh] overflow-y-auto space-y-4">
              {error && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300">
                  {error}
                </div>
              )}

              {/* Acciones contextuales sin escribir */}
              <div>
                <span className="block text-[10.5px] font-bold uppercase tracking-wider text-ink-faint mb-2">
                  Sugerencias para esta pantalla
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {accionesContextuales.map((acc) => (
                    <button
                      key={acc}
                      type="button"
                      onClick={() => {
                        setQuery(acc);
                        ejecutarConsulta(acc);
                      }}
                      className="px-3 py-1.5 rounded-full bg-paper-sunken/80 hover:bg-accent/10 border border-line hover:border-accent/40 text-xs font-medium text-ink-soft hover:text-accent transition-colors cursor-pointer"
                    >
                      {acc}
                    </button>
                  ))}
                </div>
              </div>

              {/* Resultado del agente */}
              {respuesta && (
                <div className="p-3.5 rounded-xl bg-paper-sunken/80 border border-line text-xs text-ink leading-relaxed whitespace-pre-line">
                  {respuesta}
                </div>
              )}

              {/* Opciones directas */}
              {opciones.length > 0 && (
                <div className="space-y-1.5">
                  {opciones.map((op, i) => (
                    <button
                      key={`${op.ruta}-${i}`}
                      type="button"
                      onClick={() => {
                        router.push(op.ruta);
                        setAbierto(false);
                      }}
                      className="w-full p-3 rounded-xl bg-paper hover:bg-accent/5 border border-line hover:border-accent/40 flex items-center justify-between gap-3 text-left transition-all cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="block text-xs font-bold text-ink truncate">
                          {op.titulo}
                        </span>
                        <span className="block text-[11px] text-ink-faint truncate">
                          {op.subtitulo}
                        </span>
                      </div>
                      <ArrowRight className="w-4 h-4 text-accent shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              {/* Confirmación inline */}
              {confirmacion && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-ink">
                    <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{confirmacion.titulo}</span>
                  </div>
                  <p className="text-[11px] text-ink-soft">{confirmacion.detalle}</p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmacion(null)}
                      className="px-3 py-1.5 rounded-lg border border-line bg-paper text-xs font-medium text-ink-soft cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={confirmarAccion}
                      disabled={cargando}
                      className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Confirmar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
