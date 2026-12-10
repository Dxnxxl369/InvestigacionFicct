import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:record/record.dart';
import 'package:speech_to_text/speech_to_text.dart' as stt;
import 'package:flutter_tts/flutter_tts.dart';
import 'package:flutter_pdfview/flutter_pdfview.dart';
import 'package:image_picker/image_picker.dart';
import '../../config/app_theme.dart';
import '../../services/api_service.dart';
import '../../widgets/liquid_glass.dart';
import '../convocatorias/agente_convocatoria_screen.dart';

class CopilotoFullscreenScreen extends StatefulWidget {
  final String userRole;
  final String userName;
  final int? userId;
  final String rutaActual;
  final Future<void> Function(String ruta) onNavigateRoute;

  const CopilotoFullscreenScreen({
    super.key,
    required this.userRole,
    required this.userName,
    this.userId,
    required this.rutaActual,
    required this.onNavigateRoute,
  });

  @override
  State<CopilotoFullscreenScreen> createState() =>
      _CopilotoFullscreenScreenState();
}

class _CopilotoFullscreenScreenState extends State<CopilotoFullscreenScreen>
    with SingleTickerProviderStateMixin {
  final TextEditingController _inputCtrl = TextEditingController();
  final ScrollController _scrollCtrl = ScrollController();
  final AudioRecorder _recorder = AudioRecorder();
  final stt.SpeechToText _speech = stt.SpeechToText();
  final FlutterTts _tts = FlutterTts();
  final ImagePicker _imagePicker = ImagePicker();

  late final AnimationController _micPulseCtrl;
  List<Map<String, dynamic>> _mensajes = [];
  bool _cargando = false;
  bool _escuchando = false;
  bool _usandoNativo = false;
  bool _transcribiendo = false;
  bool _ttsActivo = true;
  String _vozPerfil = 'natural';
  Map<String, dynamic>? _activeConvocatoriaDraft;
  Map<String, dynamic>? _contextoActivo;
  Uint8List? _cachedCoverBytes;
  String? _cachedCoverName;
  Uint8List? _barCoverBytes;
  String? _barCoverName;

  String get _cacheKey => 'copiloto_mobile_cache_${widget.userId ?? 0}';
  String get _draftKey => 'copiloto_mobile_conv_draft_${widget.userId ?? 0}';
  String get _ctxKey => 'copiloto_mobile_ctx_${widget.userId ?? 0}';
  String get _coverCacheKey => 'copiloto_mobile_cover_cache_${widget.userId ?? 0}';

  List<String> get _sugerencias {
    final ruta = widget.rutaActual.toLowerCase();
    final contextuales = <String>[];
    if (ruta.contains('biblioteca')) {
      contextuales.addAll(['Buscar proyectos de IA en biblioteca', 'Explorar categorías']);
    } else if (ruta.contains('convocatorias/') && (widget.userRole == 'DOCENTE' || widget.userRole == 'ADMIN')) {
      contextuales.addAll(['Resumen de esta convocatoria', 'Ver entregas por calificar']);
    }

    List<String> porRol;
    switch (widget.userRole) {
      case 'ESTUDIANTE':
        porRol = [
          'Mis tareas pendientes',
          'Ir a mis aulas',
          'Ver convocatorias',
          'Buscar en biblioteca',
        ];
        break;
      case 'DOCENTE':
        porRol = [
          'Entregas por calificar',
          'Mis aulas asignadas',
          'Crear nueva convocatoria',
          'Buscar en biblioteca',
          'Ir a reportes',
        ];
        break;
      case 'JURADO':
        porRol = [
          'Proyectos por evaluar',
          'Ir a evaluación de jurado',
          'Ir a mi perfil',
        ];
        break;
      default:
        porRol = [
          'Pendientes por revisar',
          'Publicar todas las ferias en borrador',
          'Crear una convocatoria',
          'Buscar en biblioteca',
          'Ir a reportes',
        ];
    }
    return [...contextuales, ...porRol].take(5).toList();
  }

  @override
  void initState() {
    super.initState();
    _micPulseCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 700),
    );
    _tts.setLanguage('es-ES');
    _aplicarPerfilVoz(_vozPerfil);
    _cargarPreferenciasVoz();
    _cargarCache();
  }

  Future<void> _cargarPreferenciasVoz() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final savedEnabled = prefs.getBool('copiloto_mobile_voice_enabled');
      final savedProfile = prefs.getString('copiloto_mobile_voice_profile');
      final savedDraft = prefs.getString(_draftKey);
      final savedCtx = prefs.getString(_ctxKey);
      final savedCover = prefs.getString(_coverCacheKey);
      if (!mounted) return;
      setState(() {
        if (savedEnabled != null) _ttsActivo = savedEnabled;
        if (savedProfile != null && savedProfile.isNotEmpty) _vozPerfil = savedProfile;
        if (savedDraft != null && savedDraft.isNotEmpty) {
          final parsed = jsonDecode(savedDraft);
          if (parsed is Map) _activeConvocatoriaDraft = Map<String, dynamic>.from(parsed);
        }
        if (savedCtx != null && savedCtx.isNotEmpty) {
          final parsedCtx = jsonDecode(savedCtx);
          if (parsedCtx is Map) _contextoActivo = Map<String, dynamic>.from(parsedCtx);
        }
        if (savedCover != null && savedCover.isNotEmpty) {
          final parsedCover = jsonDecode(savedCover);
          if (parsedCover is Map && parsedCover['b64'] != null) {
            _cachedCoverBytes = base64Decode(parsedCover['b64'].toString());
            _cachedCoverName = (parsedCover['name'] ?? 'portada.jpg').toString();
          }
        }
      });
      await _aplicarPerfilVoz(_vozPerfil);
    } catch (_) {}
  }

  Future<void> _limpiarPortadaCache() async {
    setState(() {
      _cachedCoverBytes = null;
      _cachedCoverName = null;
      _barCoverBytes = null;
      _barCoverName = null;
    });
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_coverCacheKey);
    } catch (_) {}
  }

  Future<void> _seleccionarPortada(ImageSource source) async {
    try {
      final picked = await _imagePicker.pickImage(
        source: source,
        imageQuality: 80,
        maxWidth: 1600,
      );
      if (picked == null) return;
      final bytes = await picked.readAsBytes();
      final name = picked.name.isNotEmpty ? picked.name : 'portada.jpg';
      if (!mounted) return;
      setState(() {
        _cachedCoverBytes = bytes;
        _cachedCoverName = name;
        _barCoverBytes = bytes;
        _barCoverName = name;
      });
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString(
          _coverCacheKey,
          jsonEncode({'b64': base64Encode(bytes), 'name': name}),
        );
      } catch (_) {}
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('No se pudo obtener la imagen: $e')),
        );
      }
    }
  }

  void _abrirSubmodalPortada(
    Color surfaceColor,
    Color borderColor,
    Color textColor,
    Color faintColor,
  ) {
    showModalBottomSheet(
      context: context,
      backgroundColor: surfaceColor,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Portada de Convocatoria',
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w800,
                  color: textColor,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                'La imagen se guarda en caché local hasta que publiques o guardes el borrador.',
                style: TextStyle(fontSize: 11.5, color: faintColor),
              ),
              const SizedBox(height: 14),
              ListTile(
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                  side: BorderSide(color: borderColor),
                ),
                leading: const Icon(Icons.camera_alt_rounded, color: AppTheme.accent),
                title: Text('Abrir Cámara',
                    style: TextStyle(fontWeight: FontWeight.w700, color: textColor)),
                onTap: () {
                  Navigator.of(ctx).pop();
                  _seleccionarPortada(ImageSource.camera);
                },
              ),
              const SizedBox(height: 8),
              ListTile(
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                  side: BorderSide(color: borderColor),
                ),
                leading: const Icon(Icons.photo_library_rounded, color: AppTheme.accent),
                title: Text('Abrir Galería',
                    style: TextStyle(fontWeight: FontWeight.w700, color: textColor)),
                onTap: () {
                  Navigator.of(ctx).pop();
                  _seleccionarPortada(ImageSource.gallery);
                },
              ),
              if (_cachedCoverBytes != null) ...[
                const SizedBox(height: 8),
                ListTile(
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                  tileColor: Colors.redAccent.withValues(alpha: 0.1),
                  leading: const Icon(Icons.delete_outline_rounded, color: Colors.redAccent),
                  title: const Text('Quitar portada en caché',
                      style: TextStyle(fontWeight: FontWeight.w700, color: Colors.redAccent)),
                  onTap: () {
                    Navigator.of(ctx).pop();
                    _limpiarPortadaCache();
                  },
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _aplicarPerfilVoz(String perfil) async {
    try {
      if (perfil == 'mujer') {
        await _tts.setPitch(1.18);
        await _tts.setSpeechRate(0.54);
      } else if (perfil == 'grave') {
        await _tts.setPitch(0.82);
        await _tts.setSpeechRate(0.48);
      } else if (perfil == 'rapida') {
        await _tts.setPitch(1.0);
        await _tts.setSpeechRate(0.64);
      } else {
        await _tts.setPitch(1.0);
        await _tts.setSpeechRate(0.52);
      }
    } catch (_) {}
  }

  @override
  void dispose() {
    _speech.stop();
    _recorder.dispose();
    _tts.stop();
    _micPulseCtrl.dispose();
    _inputCtrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  Future<void> _leerEnVozAlta(String texto) async {
    if (!_ttsActivo) return;
    try {
      await _tts.stop();
      final limpio = texto.replaceAll(RegExp(r'[*_`#]'), '').trim();
      if (limpio.isEmpty) return;
      await _tts.speak(limpio.length > 420 ? limpio.substring(0, 420) : limpio);
    } catch (_) {}
  }

  Future<void> _toggleMicrofono() async {
    if (_cargando || _transcribiendo) return;

    if (_escuchando) {
      _micPulseCtrl.stop();
      _micPulseCtrl.reset();
      if (_usandoNativo) {
        await _speech.stop();
        final textoActual = _inputCtrl.text.trim();
        if (!mounted) return;
        setState(() {
          _escuchando = false;
          _usandoNativo = false;
        });
        if (textoActual.isNotEmpty) {
          await _enviarMensaje(textoActual);
        }
        return;
      }

      setState(() {
        _escuchando = false;
        _transcribiendo = true;
      });
      try {
        final path = await _recorder.stop();
        if (path != null && path.isNotEmpty) {
          final texto = await ApiService.transcribirAudioCopiloto(path);
          try {
            final f = File(path);
            if (await f.exists()) await f.delete();
          } catch (_) {}
          if (!mounted) return;
          if (texto != null && texto.isNotEmpty) {
            _inputCtrl.text = texto;
            setState(() => _transcribiendo = false);
            await _enviarMensaje(texto);
            return;
          } else {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('No se detectó voz clara. Intenta nuevamente.')),
            );
          }
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
          );
        }
      } finally {
        if (mounted) setState(() => _transcribiendo = false);
      }
      return;
    }

    // 1. Intentar reconocimiento nativo en vivo (muestra palabras en tiempo real)
    try {
      final disponible = await _speech.initialize(
        onStatus: (status) {
          if ((status == 'done' || status == 'notListening') && mounted && _escuchando && _usandoNativo) {
            _micPulseCtrl.stop();
            _micPulseCtrl.reset();
            final textoFinal = _inputCtrl.text.trim();
            setState(() {
              _escuchando = false;
              _usandoNativo = false;
            });
            if (textoFinal.isNotEmpty) {
              _enviarMensaje(textoFinal);
            }
          }
        },
        onError: (_) {
          if (mounted && _escuchando && _usandoNativo) {
            _micPulseCtrl.stop();
            _micPulseCtrl.reset();
            setState(() {
              _escuchando = false;
              _usandoNativo = false;
            });
          }
        },
      );

      if (disponible) {
        if (!mounted) return;
        setState(() {
          _escuchando = true;
          _usandoNativo = true;
        });
        _micPulseCtrl.repeat(reverse: true);
        await _speech.listen(
          listenOptions: stt.SpeechListenOptions(
            localeId: 'es_ES',
            partialResults: true,
            listenMode: stt.ListenMode.dictation,
          ),
          onResult: (res) {
            if (!mounted) return;
            final texto = res.recognizedWords;
            _inputCtrl.value = TextEditingValue(
              text: texto,
              selection: TextSelection.collapsed(offset: texto.length),
            );
            if (res.finalResult) {
              _micPulseCtrl.stop();
              _micPulseCtrl.reset();
              setState(() {
                _escuchando = false;
                _usandoNativo = false;
              });
              if (texto.trim().isNotEmpty) {
                _enviarMensaje(texto.trim());
              }
            }
          },
        );
        return;
      }
    } catch (_) {}

    // 2. Respaldo por grabación de audio si el dispositivo no tiene motor nativo
    try {
      final tienePermiso = await _recorder.hasPermission();
      if (!tienePermiso) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Activa el permiso de micrófono para usar el dictado por voz.')),
        );
        return;
      }
      final dir = await getTemporaryDirectory();
      final path = '${dir.path}/copiloto_voz_${DateTime.now().millisecondsSinceEpoch}.m4a';
      await _recorder.start(
        const RecordConfig(encoder: AudioEncoder.aacLc, bitRate: 64000, sampleRate: 16000),
        path: path,
      );
      if (!mounted) return;
      setState(() {
        _escuchando = true;
        _usandoNativo = false;
      });
      _micPulseCtrl.repeat(reverse: true);
    } catch (e) {
      _micPulseCtrl.stop();
      _micPulseCtrl.reset();
      if (mounted) {
        setState(() {
          _escuchando = false;
          _usandoNativo = false;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('No se pudo iniciar la grabación: $e')),
        );
      }
    }
  }

  Map<String, dynamic> _mensajeBienvenida() {
    final nombre = widget.userName.split(' ').first;
    return {
      'id': 'welcome',
      'role': 'assistant',
      'content':
          'Hola $nombre, soy tu Copiloto FICCT. Pídeme ver tus pendientes, activar tareas, publicar convocatorias o generar reportes PDF.',
    };
  }

  Future<void> _cargarCache() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_cacheKey);
      if (raw != null && raw.isNotEmpty) {
        final decoded = jsonDecode(raw);
        if (decoded is List && decoded.isNotEmpty) {
          if (!mounted) return;
          setState(() {
            _mensajes = decoded
                .map((e) => Map<String, dynamic>.from(e as Map))
                .toList();
          });
          _scrollAlFinal();
          return;
        }
      }
    } catch (_) {}
    if (!mounted) return;
    setState(() {
      _mensajes = [_mensajeBienvenida()];
    });
  }

  Future<void> _guardarCache() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final recortados = _mensajes.length > 25
          ? _mensajes.sublist(_mensajes.length - 25)
          : _mensajes;
      final ligeros = recortados.map((m) {
        final copia = Map<String, dynamic>.from(m);
        if (copia['reporte'] is Map) {
          final rep = Map<String, dynamic>.from(copia['reporte'] as Map);
          rep['pdfBase64'] = '';
          copia['reporte'] = rep;
        }
        return copia;
      }).toList();
      await prefs.setString(_cacheKey, jsonEncode(ligeros));
    } catch (_) {}
  }

  Future<void> _limpiarChat() async {
    setState(() {
      _mensajes = [_mensajeBienvenida()];
      _activeConvocatoriaDraft = null;
      _contextoActivo = null;
    });
    await _limpiarPortadaCache();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_cacheKey);
      await prefs.remove(_draftKey);
      await prefs.remove(_ctxKey);
    } catch (_) {}
  }

  void _scrollAlFinal() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollCtrl.hasClients) {
        _scrollCtrl.animateTo(
          _scrollCtrl.position.maxScrollExtent,
          duration: const Duration(milliseconds: 260),
          curve: Curves.easeOut,
        );
      }
    });
  }

  Future<void> _enviarMensaje([String? textoDirecto]) async {
    final texto = (textoDirecto ?? _inputCtrl.text).trim();
    if (texto.isEmpty || _cargando) return;

    if (_escuchando) {
      try {
        await _recorder.stop();
      } catch (_) {}
      _micPulseCtrl.stop();
      _micPulseCtrl.reset();
      _escuchando = false;
    }
    if (textoDirecto == null) _inputCtrl.clear();

    final historial = _mensajes
        .where((m) => m['id'] != 'welcome')
        .toList()
        .reversed
        .take(8)
        .toList()
        .reversed
        .map((m) => <String, String>{
              'remitente': m['role'] == 'user' ? 'USER' : 'COPILOTO',
              'texto': (m['content'] ?? '').toString(),
            })
        .toList();

    final adjuntaBytes = _barCoverBytes;
    final adjuntaNombre = _barCoverName;
    setState(() {
      _mensajes.add({
        'id': 'u-${DateTime.now().millisecondsSinceEpoch}',
        'role': 'user',
        'content': texto,
        if (adjuntaBytes != null) 'imagenB64': base64Encode(adjuntaBytes),
      });
      _barCoverBytes = null;
      _barCoverName = null;
      _cargando = true;
    });
    _guardarCache();
    _scrollAlFinal();

    final lowerMsg = texto.toLowerCase();
    final esAccionCatalogoOLote = RegExp(
      r'\b(todas|todos|pasa|pasar|cambia|cambiar|publica|publicar|borrador|archiva|archivar|finaliza|finalizar|lista|listar|cuantas|cuántas)\b',
    ).hasMatch(lowerMsg);
    final tieneCrearActivo = _mensajes.isNotEmpty &&
        _mensajes.last['confirmacion'] is Map &&
        (_mensajes.last['confirmacion'] as Map)['tipoAccion'] == 'CREAR_CONVOCATORIA' &&
        _mensajes.last['confirmacionResuelta'] != true;
    final draftAEnviar = (esAccionCatalogoOLote && !tieneCrearActivo) ? null : _activeConvocatoriaDraft;

    final resp = await ApiService.chatCopiloto(
      mensaje: texto,
      historial: historial,
      rutaActual: widget.rutaActual,
      draftConvocatoria: draftAEnviar,
      contextoActivo: _contextoActivo,
      tienePortadaAdjunta: adjuntaBytes != null,
      nombrePortadaAdjunta: adjuntaNombre,
    );

    if (!mounted) return;
    if (resp['contextoActivo'] is Map) {
      _contextoActivo = Map<String, dynamic>.from(resp['contextoActivo'] as Map);
      SharedPreferences.getInstance().then((p) => p.setString(_ctxKey, jsonEncode(_contextoActivo)));
    }

    final accion = (resp['accion'] ?? 'NONE').toString();
    if (resp['confirmacionPendiente'] is Map) {
      final cp = Map<String, dynamic>.from(resp['confirmacionPendiente'] as Map);
      if (cp['tipoAccion'] == 'CREAR_CONVOCATORIA' && cp['datosConvocatoria'] is Map) {
        _activeConvocatoriaDraft = Map<String, dynamic>.from(cp['datosConvocatoria'] as Map);
        SharedPreferences.getInstance().then((prefs) => prefs.setString(_draftKey, jsonEncode(_activeConvocatoriaDraft)));
        for (final m in _mensajes) {
          if (m['confirmacion'] is Map && (m['confirmacion'] as Map)['tipoAccion'] == 'CREAR_CONVOCATORIA') {
            m['confirmacionResuelta'] = true;
          }
        }
      }
    }
    final msgBot = <String, dynamic>{
      'id': 'b-${DateTime.now().millisecondsSinceEpoch}',
      'role': 'assistant',
      'content': (resp['mensaje'] ?? 'Listo.').toString(),
      if (resp['opciones'] is List && (resp['opciones'] as List).isNotEmpty)
        'opciones': (resp['opciones'] as List)
            .map((e) => Map<String, dynamic>.from(e as Map))
            .toList(),
      if (resp['confirmacionPendiente'] is Map)
        'confirmacion':
            Map<String, dynamic>.from(resp['confirmacionPendiente'] as Map),
      'confirmacionResuelta': false,
      if (resp['reporteGenerado'] is Map)
        'reporte': Map<String, dynamic>.from(resp['reporteGenerado'] as Map),
    };

    setState(() {
      _mensajes.add(msgBot);
      _cargando = false;
    });
    _guardarCache();
    _scrollAlFinal();
    _leerEnVozAlta(msgBot['content'].toString());

    if (accion == 'NAVEGAR' && resp['rutaDestino'] != null) {
      final ruta = resp['rutaDestino'].toString();
      await Future.delayed(const Duration(milliseconds: 500));
      if (!mounted) return;
      Navigator.of(context).pop();
      await widget.onNavigateRoute(ruta);
    } else if (accion == 'ABRIR_AGENTE_CONVOCATORIA') {
      await _abrirHandoffAgenteConvocatoria();
    }
  }

  Future<void> _abrirHandoffAgenteConvocatoria() async {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (_) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        content: const Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            SizedBox(height: 8),
            CircularProgressIndicator(),
            SizedBox(height: 16),
            Text(
              'Transfiriendo al Agente IA',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
            ),
            SizedBox(height: 6),
            Text(
              'Abriendo el asistente para crear tu convocatoria...',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12),
            ),
          ],
        ),
      ),
    );
    await Future.delayed(const Duration(milliseconds: 850));
    if (!mounted) return;
    Navigator.of(context).pop(); // cerrar dialog
    Navigator.of(context).pop(); // cerrar copiloto fullscreen
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => AgenteConvocatoriaScreen(
          onBack: () => Navigator.of(ctx).pop(),
        ),
      ),
    );
  }

  Future<void> _confirmarAccion(
      String msgId, Map<String, dynamic> conf, {String? estadoOverride}) async {
    if (_cargando) return;
    List<int>? targetIds;
    if (conf['items'] is List && (conf['items'] as List).isNotEmpty) {
      targetIds = (conf['items'] as List)
          .where((it) => (it as Map)['seleccionado'] == true)
          .map((it) => int.parse((it as Map)['id'].toString()))
          .toList();
      if (targetIds.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
              content: Text('Selecciona al menos un elemento para aplicar.')),
        );
        return;
      }
    }

    setState(() {
      _cargando = true;
    });

    Map<String, dynamic>? datosConvocatoriaFinal;
    if (conf['datosConvocatoria'] is Map) {
      datosConvocatoriaFinal = Map<String, dynamic>.from(conf['datosConvocatoria'] as Map);
      if (estadoOverride != null) {
        datosConvocatoriaFinal['estado'] = estadoOverride;
        datosConvocatoriaFinal['estadoDestino'] = estadoOverride;
      }
      if ((conf['tipoAccion'] == 'CREAR_CONVOCATORIA' ||
              conf['tipoAccion'] == 'EDITAR_CONVOCATORIA') &&
          _cachedCoverBytes != null) {
        final up = await ApiService.subirImagen(
          _cachedCoverBytes!,
          _cachedCoverName ?? 'portada.jpg',
        );
        if (up != null && up['url'] != null) {
          datosConvocatoriaFinal['imagenPortada'] = up['url'].toString();
        }
      }
    }

    setState(() {
      for (final m in _mensajes) {
        if (m['id'] == msgId) m['confirmacionResuelta'] = true;
      }
    });
    _guardarCache();

    final resp = await ApiService.confirmarCopiloto({
      'tipoAccion': conf['tipoAccion'],
      'targetId': conf['targetId'] ?? 0,
      if (targetIds != null) 'targetIds': targetIds,
      'valorTexto': conf['valorTexto'],
      'habilitada': conf['habilitada'],
      'fechaHabilitacion': conf['fechaHabilitacion'],
      'fechaEntrega': conf['fechaEntrega'],
      'fechaCorte': conf['fechaCorte'],
      if (datosConvocatoriaFinal != null) 'datosConvocatoria': datosConvocatoriaFinal,
      if (_contextoActivo != null && _contextoActivo!.isNotEmpty) 'contextoActivo': _contextoActivo,
    });
    if (resp['contextoActivo'] is Map) {
      _contextoActivo = Map<String, dynamic>.from(resp['contextoActivo'] as Map);
      SharedPreferences.getInstance().then((p) => p.setString(_ctxKey, jsonEncode(_contextoActivo)));
    }
    if (conf['tipoAccion'] == 'CREAR_CONVOCATORIA' ||
        conf['tipoAccion'] == 'EDITAR_CONVOCATORIA') {
      _activeConvocatoriaDraft = null;
      SharedPreferences.getInstance().then((prefs) => prefs.remove(_draftKey));
      await _limpiarPortadaCache();
    }

    if (!mounted) return;
    setState(() {
      _mensajes.add({
        'id': 'conf-${DateTime.now().millisecondsSinceEpoch}',
        'role': 'assistant',
        'content': (resp['mensaje'] ?? 'Acción aplicada.').toString(),
      });
      _cargando = false;
    });
    _guardarCache();
    _scrollAlFinal();
  }

  void _cancelarAccion(String msgId) {
    _activeConvocatoriaDraft = null;
    SharedPreferences.getInstance().then((prefs) => prefs.remove(_draftKey));
    _limpiarPortadaCache();
    setState(() {
      for (final m in _mensajes) {
        if (m['id'] == msgId) m['confirmacionResuelta'] = true;
      }
      _mensajes.add({
        'id': 'canc-${DateTime.now().millisecondsSinceEpoch}',
        'role': 'assistant',
        'content': 'Acción cancelada. No se realizó ningún cambio.',
      });
    });
    _guardarCache();
    _scrollAlFinal();
  }

  Future<String?> _resolverPdfBase64(Map<String, dynamic> rep) async {
    String b64 = (rep['pdfBase64'] ?? '').toString();
    if (b64.isNotEmpty) return b64;

    final ruta = (rep['rutaReportes'] ?? '').toString();
    final q = Uri.tryParse(ruta)?.queryParameters['q'] ??
        (rep['titulo'] ?? '').toString();
    if (q.isNotEmpty) {
      try {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Generando vista previa del PDF...')),
          );
        }
        final resp = await ApiService.chatCopiloto(
          mensaje: 'Generar reporte PDF de: $q',
          historial: const [],
          rutaActual: widget.rutaActual,
        );
        final nuevoRep = resp['reporteGenerado'];
        if (nuevoRep is Map) {
          b64 = (nuevoRep['pdfBase64'] ?? '').toString();
          if (b64.isNotEmpty) rep['pdfBase64'] = b64;
        }
      } catch (_) {}
    }
    if (b64.isEmpty && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No se pudo obtener el PDF. Usa "Ver tabla" para exportarlo.')),
      );
      return null;
    }
    return b64;
  }

  Future<void> _previsualizarPdf(Map<String, dynamic> rep) async {
    final b64 = await _resolverPdfBase64(rep);
    if (b64 == null || b64.isEmpty) return;

    try {
      final bytes = base64Decode(b64);
      final tmp = await getTemporaryDirectory();
      final nombre = (rep['nombreArchivo'] ?? 'reporte_ficct.pdf').toString();
      final file = File('${tmp.path}/preview_$nombre');
      await file.writeAsBytes(bytes);

      if (!mounted) return;
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => _PdfPreviewPage(
            filePath: file.path,
            titulo: (rep['titulo'] ?? 'Vista previa PDF').toString(),
            onDescargar: () => _descargarYCompartirReporte(rep),
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('No se pudo previsualizar el PDF: $e')),
      );
    }
  }

  Future<void> _descargarYCompartirReporte(Map<String, dynamic> rep) async {
    final b64 = await _resolverPdfBase64(rep);
    if (b64 == null || b64.isEmpty) return;
    final nombre = (rep['nombreArchivo'] ?? 'reporte_ficct.pdf').toString();

    try {
      final bytes = base64Decode(b64);
      Directory? targetDir;
      if (Platform.isAndroid) {
        final dl = Directory('/storage/emulated/0/Download');
        if (await dl.exists()) targetDir = dl;
      }
      targetDir ??= await getApplicationDocumentsDirectory();
      final file = File('${targetDir.path}/$nombre');
      await file.writeAsBytes(bytes);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('PDF guardado: $nombre')),
        );
      }
      await SharePlus.instance.share(
        ShareParams(
          files: [XFile(file.path)],
          text: (rep['titulo'] ?? 'Reporte FICCT').toString(),
        ),
      );
    } catch (e) {
      // Fallback a directorio temporal si Download no permite escritura directa
      try {
        final bytes = base64Decode(b64);
        final tmp = await getTemporaryDirectory();
        final file = File('${tmp.path}/$nombre');
        await file.writeAsBytes(bytes);
        await SharePlus.instance.share(
          ShareParams(
            files: [XFile(file.path)],
            text: (rep['titulo'] ?? 'Reporte FICCT').toString(),
          ),
        );
      } catch (e2) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('No se pudo descargar el PDF: $e2')),
        );
      }
    }
  }

  Future<void> _seleccionarFechaHora(
      String msgId, String campo, String valorActual) async {
    DateTime inicial = DateTime.tryParse(valorActual) ?? DateTime.now();
    final fecha = await showDatePicker(
      context: context,
      initialDate: inicial,
      firstDate: DateTime(2024),
      lastDate: DateTime(2030),
    );
    if (fecha == null || !mounted) return;

    final hora = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(inicial),
    );
    if (!mounted) return;

    final h = hora ?? TimeOfDay.fromDateTime(inicial);
    final dt = DateTime(fecha.year, fecha.month, fecha.day, h.hour, h.minute);
    final formatted =
        '${dt.year.toString().padLeft(4, '0')}-${dt.month.toString().padLeft(2, '0')}-${dt.day.toString().padLeft(2, '0')}T${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';

    setState(() {
      for (final m in _mensajes) {
        if (m['id'] == msgId && m['confirmacion'] is Map) {
          (m['confirmacion'] as Map)[campo] = formatted;
        }
      }
    });
    _guardarCache();
  }

  TextSpan _formatearNegritas(String texto, Color textColor) {
    // Convierte viñetas Markdown '* ' o '- ' al inicio de línea en '• ' para no romper negritas
    final normalizado = texto.replaceAllMapped(
      RegExp(r'^(\s*)[*-]\s+', multiLine: true),
      (m) => '${m.group(1)}• ',
    );
    final regex = RegExp(r'(\*\*.+?\*\*|__.+?__|\*[^\s*][^*]*?\*)', dotAll: true);
    final spans = <TextSpan>[];
    int start = 0;

    for (final match in regex.allMatches(normalizado)) {
      if (match.start > start) {
        spans.add(TextSpan(text: normalizado.substring(start, match.start)));
      }
      final raw = match.group(0)!;
      final clean = (raw.startsWith('**') || raw.startsWith('__'))
          ? raw.substring(2, raw.length - 2)
          : raw.substring(1, raw.length - 1);
      spans.add(TextSpan(
        text: clean,
        style: const TextStyle(fontWeight: FontWeight.w700),
      ));
      start = match.end;
    }
    if (start < normalizado.length) {
      spans.add(TextSpan(text: normalizado.substring(start)));
    }
    return TextSpan(
      style: TextStyle(color: textColor, fontSize: 13.5, height: 1.4),
      children: spans,
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bgColor = isDark ? const Color(0xFF0B1120) : const Color(0xFFF8FAFC);
    final surfaceColor = isDark ? const Color(0xFF151E32) : Colors.white;
    final borderColor =
        isDark ? Colors.white.withValues(alpha: 0.12) : Colors.black12;
    final textColor = isDark ? const Color(0xFFF1F5F9) : const Color(0xFF0F172A);
    final faintColor = isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    return Scaffold(
      backgroundColor: bgColor,
      body: SafeArea(
        child: Column(
          children: [
            // Cabecera compacta a pantalla completa
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: surfaceColor,
                border: Border(bottom: BorderSide(color: borderColor)),
              ),
              child: Row(
                children: [
                  IconButton(
                    icon: Icon(Icons.arrow_back_ios_new_rounded,
                        size: 18, color: textColor),
                    onPressed: () => Navigator.of(context).pop(),
                    tooltip: 'Minimizar a burbuja',
                  ),
                  Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [AppTheme.accent, Color(0xFF2563EB)],
                      ),
                      borderRadius: BorderRadius.circular(11),
                    ),
                    child: const Icon(Icons.smart_toy_rounded,
                        color: Colors.white, size: 18),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Copiloto FICCT',
                          style: TextStyle(
                            fontSize: 14.5,
                            fontWeight: FontWeight.w800,
                            color: textColor,
                          ),
                        ),
                        Text(
                          '${widget.userRole} · Borrador en sesión',
                          style: TextStyle(fontSize: 11, color: faintColor),
                        ),
                      ],
                    ),
                  ),
                  PopupMenuButton<String>(
                    icon: Icon(Icons.record_voice_over_rounded, color: _ttsActivo ? AppTheme.accent : faintColor, size: 19),
                    tooltip: 'Cambiar voz del agente',
                    onSelected: (val) async {
                      setState(() {
                        _vozPerfil = val;
                        _ttsActivo = true;
                      });
                      await _aplicarPerfilVoz(val);
                      final prefs = await SharedPreferences.getInstance();
                      await prefs.setString('copiloto_mobile_voice_profile', val);
                      await prefs.setBool('copiloto_mobile_voice_enabled', true);
                    },
                    itemBuilder: (_) => const [
                      PopupMenuItem(value: 'natural', child: Text('Voz: Natural')),
                      PopupMenuItem(value: 'mujer', child: Text('Voz: Mujer')),
                      PopupMenuItem(value: 'grave', child: Text('Voz: Grave')),
                      PopupMenuItem(value: 'rapida', child: Text('Voz: Rápida')),
                    ],
                  ),
                  IconButton(
                    icon: Icon(
                      _ttsActivo ? Icons.volume_up_rounded : Icons.volume_off_rounded,
                      color: _ttsActivo ? AppTheme.accent : faintColor,
                      size: 20,
                    ),
                    onPressed: () async {
                      final next = !_ttsActivo;
                      setState(() => _ttsActivo = next);
                      if (!next) _tts.stop();
                      final prefs = await SharedPreferences.getInstance();
                      await prefs.setBool('copiloto_mobile_voice_enabled', next);
                    },
                    tooltip: _ttsActivo ? 'Desactivar voz del agente' : 'Activar voz del agente',
                  ),
                  IconButton(
                    icon: Icon(Icons.refresh_rounded, color: faintColor, size: 20),
                    onPressed: _limpiarChat,
                    tooltip: 'Limpiar conversación',
                  ),
                ],
              ),
            ),

            // Lista de mensajes
            Expanded(
              child: ListView.builder(
                controller: _scrollCtrl,
                padding: const EdgeInsets.all(14),
                itemCount: _mensajes.length + (_cargando ? 1 : 0),
                itemBuilder: (context, index) {
                  if (index == _mensajes.length) {
                    return Align(
                      alignment: Alignment.centerLeft,
                      child: Container(
                        margin: const EdgeInsets.only(top: 6),
                        padding: const EdgeInsets.symmetric(
                            horizontal: 12, vertical: 9),
                        decoration: BoxDecoration(
                          color: surfaceColor,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: borderColor),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const SizedBox(
                              width: 14,
                              height: 14,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            ),
                            const SizedBox(width: 8),
                            Text('Consultando...',
                                style:
                                    TextStyle(fontSize: 12, color: faintColor)),
                          ],
                        ),
                      ),
                    );
                  }

                  final msg = _mensajes[index];
                  final isUser = msg['role'] == 'user';
                  final opciones =
                      msg['opciones'] as List<Map<String, dynamic>>?;
                  final conf = msg['confirmacion'] as Map<String, dynamic>?;
                  final confResuelta = msg['confirmacionResuelta'] == true;
                  final rep = msg['reporte'] as Map<String, dynamic>?;

                  return Column(
                    crossAxisAlignment: isUser
                        ? CrossAxisAlignment.end
                        : CrossAxisAlignment.start,
                    children: [
                      Container(
                        constraints: BoxConstraints(
                          maxWidth: MediaQuery.of(context).size.width * 0.86,
                        ),
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.symmetric(
                            horizontal: 13, vertical: 10),
                        decoration: BoxDecoration(
                          color: isUser ? AppTheme.accent : surfaceColor,
                          borderRadius: BorderRadius.only(
                            topLeft: const Radius.circular(16),
                            topRight: const Radius.circular(16),
                            bottomLeft: Radius.circular(isUser ? 16 : 4),
                            bottomRight: Radius.circular(isUser ? 4 : 16),
                          ),
                          border: isUser
                              ? null
                              : Border.all(color: borderColor),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if ((msg['imagenB64'] ?? '').toString().isNotEmpty) ...[
                              ClipRRect(
                                borderRadius: BorderRadius.circular(10),
                                child: Image.memory(
                                  base64Decode(msg['imagenB64'].toString()),
                                  height: 130,
                                  width: double.infinity,
                                  fit: BoxFit.cover,
                                ),
                              ),
                              const SizedBox(height: 6),
                            ],
                            SelectableText.rich(
                              _formatearNegritas(
                                (msg['content'] ?? '').toString(),
                                isUser ? Colors.white : textColor,
                              ),
                            ),
                            const SizedBox(height: 4),
                            GestureDetector(
                              onTap: () async {
                                final messenger = ScaffoldMessenger.of(context);
                                await Clipboard.setData(ClipboardData(text: (msg['content'] ?? '').toString()));
                                if (!mounted) return;
                                messenger.showSnackBar(
                                  const SnackBar(
                                    content: Text('Mensaje copiado'),
                                    duration: Duration(milliseconds: 1200),
                                  ),
                                );
                              },
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    Icons.copy_rounded,
                                    size: 13,
                                    color: isUser ? Colors.white70 : faintColor,
                                  ),
                                  const SizedBox(width: 4),
                                  Text(
                                    'Copiar',
                                    style: TextStyle(
                                      fontSize: 10,
                                      color: isUser ? Colors.white70 : faintColor,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),

                      // Tarjetas clicables Spotlight Liquid Glass
                      if (opciones != null && opciones.isNotEmpty)
                        ...opciones.map((op) {
                          final badge = (op['badge'] ?? '').toString();
                          final alDia = badge.startsWith('0 ');
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 7),
                            child: InkWell(
                              onTap: () async {
                                Navigator.of(context).pop();
                                await widget.onNavigateRoute(
                                    (op['ruta'] ?? '/dashboard').toString());
                              },
                              borderRadius: BorderRadius.circular(15),
                              child: LiquidGlassContainer(
                                blur: 12,
                                borderRadius: 15,
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 12, vertical: 10),
                                border: Border.all(
                                  color: AppTheme.accent.withValues(alpha: 0.35),
                                  width: 1.2,
                                ),
                                child: Row(
                                children: [
                                  const Icon(Icons.explore_outlined,
                                      size: 16, color: AppTheme.accent),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          (op['titulo'] ?? '').toString(),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 12.5,
                                            fontWeight: FontWeight.w700,
                                            color: textColor,
                                          ),
                                        ),
                                        if ((op['subtitulo'] ?? '')
                                            .toString()
                                            .isNotEmpty)
                                          Text(
                                            (op['subtitulo'] ?? '').toString(),
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(
                                                fontSize: 11, color: faintColor),
                                          ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 8, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: (alDia
                                              ? Colors.green
                                              : Colors.amber)
                                          .withValues(alpha: 0.16),
                                      borderRadius: BorderRadius.circular(99),
                                    ),
                                    child: Text(
                                      alDia ? 'Al día' : badge,
                                      style: TextStyle(
                                        fontSize: 10.5,
                                        fontWeight: FontWeight.w700,
                                        color: alDia
                                            ? Colors.green.shade400
                                            : Colors.amber.shade400,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            ),
                          );
                        }),

                      // Tarjeta de Confirmacion Human-in-the-Loop
                      if (conf != null && !confResuelta)
                        _buildConfirmCard(
                          msg['id'].toString(),
                          conf,
                          surfaceColor,
                          borderColor,
                          textColor,
                          faintColor,
                        ),

                      // Tarjeta de Reporte PDF / CSV
                      if (rep != null)
                        Container(
                          width: double.infinity,
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: const Color(0xFF10B981).withValues(alpha: 0.08),
                            borderRadius: BorderRadius.circular(15),
                            border: Border.all(
                                color: const Color(0xFF10B981).withValues(alpha: 0.35)),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  const Icon(Icons.picture_as_pdf_rounded,
                                      color: Color(0xFF10B981), size: 20),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          (rep['titulo'] ?? 'Reporte')
                                              .toString(),
                                          style: TextStyle(
                                            fontSize: 12.5,
                                            fontWeight: FontWeight.w700,
                                            color: textColor,
                                          ),
                                        ),
                                        Text(
                                          (rep['resumen'] ?? '').toString(),
                                          style: TextStyle(
                                              fontSize: 11, color: faintColor),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              Row(
                                children: [
                                  Expanded(
                                    child: Container(
                                      height: 36,
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF10B981),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Row(
                                        children: [
                                          Expanded(
                                            child: InkWell(
                                              onTap: () => _descargarYCompartirReporte(rep),
                                              borderRadius: const BorderRadius.horizontal(
                                                left: Radius.circular(10),
                                              ),
                                              child: const Center(
                                                child: Row(
                                                  mainAxisSize: MainAxisSize.min,
                                                  children: [
                                                    Icon(Icons.download_rounded,
                                                        size: 16, color: Colors.white),
                                                    SizedBox(width: 6),
                                                    Text(
                                                      'Descargar PDF',
                                                      style: TextStyle(
                                                        fontSize: 12,
                                                        fontWeight: FontWeight.w700,
                                                        color: Colors.white,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                            ),
                                          ),
                                          Container(
                                            width: 1,
                                            height: 20,
                                            color: Colors.white.withValues(alpha: 0.28),
                                          ),
                                          Tooltip(
                                            message: 'Previsualizar PDF',
                                            child: InkWell(
                                              onTap: () => _previsualizarPdf(rep),
                                              borderRadius: const BorderRadius.horizontal(
                                                right: Radius.circular(10),
                                              ),
                                              child: const Padding(
                                                padding: EdgeInsets.symmetric(
                                                    horizontal: 11, vertical: 8),
                                                child: Icon(
                                                  Icons.visibility_rounded,
                                                  size: 17,
                                                  color: Colors.white,
                                                ),
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  OutlinedButton(
                                    style: OutlinedButton.styleFrom(
                                      padding: const EdgeInsets.symmetric(
                                          horizontal: 12, vertical: 8),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                    ),
                                    onPressed: () async {
                                      String ruta = (rep['rutaReportes'] ?? '/dashboard/reportes').toString();
                                      if (!ruta.contains('q=') && !ruta.contains('prompt=')) {
                                        final q = (rep['titulo'] ?? '').toString().trim();
                                        if (q.isNotEmpty) {
                                          ruta = '/dashboard/reportes?q=${Uri.encodeQueryComponent(q)}';
                                        }
                                      }
                                      Navigator.of(context).pop();
                                      await widget.onNavigateRoute(ruta);
                                    },
                                    child: const Text('Ver tabla',
                                        style: TextStyle(fontSize: 12)),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                    ],
                  );
                },
              ),
            ),

            // Sugerencias rapidas horizontales para aprovechar alto en movil
            if (_mensajes.length <= 2 && !_cargando)
              SizedBox(
                height: 38,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  itemCount: _sugerencias.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 6),
                  itemBuilder: (_, idx) => ActionChip(
                    label: Text(_sugerencias[idx],
                        style: const TextStyle(fontSize: 11.5)),
                    onPressed: () => _enviarMensaje(_sugerencias[idx]),
                  ),
                ),
              ),

            // Indicador de grabacion o transcripcion activa
            if (_escuchando || _transcribiendo)
              Container(
                width: double.infinity,
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                color: (_escuchando ? Colors.redAccent : AppTheme.accent)
                    .withValues(alpha: 0.14),
                child: Row(
                  children: [
                    if (_escuchando)
                      FadeTransition(
                        opacity: Tween<double>(begin: 0.35, end: 1.0)
                            .animate(_micPulseCtrl),
                        child: const Icon(Icons.fiber_manual_record_rounded,
                            color: Colors.redAccent, size: 12),
                      )
                    else
                      const SizedBox(
                        width: 12,
                        height: 12,
                        child: CircularProgressIndicator(
                            strokeWidth: 2, color: AppTheme.accent),
                      ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _escuchando
                            ? (_usandoNativo
                                ? 'Escuchando en vivo... habla ahora'
                                : 'Grabando audio... toca el micrófono para enviar')
                            : 'Procesando voz...',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w600,
                          color: _escuchando ? Colors.redAccent : AppTheme.accentDark,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

            // Chip de portada en barra lista para enviar con el siguiente mensaje
            if (_barCoverBytes != null)
              Container(
                margin: const EdgeInsets.fromLTRB(12, 0, 12, 6),
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: Colors.amber.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Colors.amber.withValues(alpha: 0.45)),
                ),
                child: Row(
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(6),
                      child: Image.memory(
                        _barCoverBytes!,
                        width: 28,
                        height: 28,
                        fit: BoxFit.cover,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Portada lista: ${_barCoverName ?? "imagen.jpg"}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: textColor),
                      ),
                    ),
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      icon: const Icon(Icons.close_rounded, size: 16, color: Colors.redAccent),
                      onPressed: _limpiarPortadaCache,
                    ),
                  ],
                ),
              ),

            // Barra inferior de entrada + Camara + Microfono
            Container(
              padding: const EdgeInsets.fromLTRB(10, 8, 10, 12),
              decoration: BoxDecoration(
                color: surfaceColor,
                border: Border(top: BorderSide(color: borderColor)),
              ),
              child: Row(
                children: [
                  Material(
                    color: _barCoverBytes != null
                        ? Colors.amber.withValues(alpha: 0.16)
                        : bgColor,
                    borderRadius: BorderRadius.circular(14),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: _cargando
                          ? null
                          : () => _abrirSubmodalPortada(
                              surfaceColor, borderColor, textColor, faintColor),
                      child: Container(
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: _barCoverBytes != null
                                ? Colors.amber.shade600
                                : borderColor,
                          ),
                        ),
                        child: Icon(
                          Icons.add_a_photo_outlined,
                          color: _barCoverBytes != null
                              ? Colors.amber.shade700
                              : faintColor,
                          size: 20,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                  AnimatedBuilder(
                    animation: _micPulseCtrl,
                    builder: (_, child) {
                      final scale =
                          _escuchando ? 1.0 + (_micPulseCtrl.value * 0.12) : 1.0;
                      return Transform.scale(scale: scale, child: child);
                    },
                    child: Material(
                      color: _escuchando ? Colors.redAccent : bgColor,
                      borderRadius: BorderRadius.circular(14),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(14),
                        onTap: (_cargando || _transcribiendo) ? null : _toggleMicrofono,
                        child: Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color:
                                  _escuchando ? Colors.redAccent : borderColor,
                            ),
                            boxShadow: _escuchando
                                ? [
                                    BoxShadow(
                                      color: Colors.redAccent
                                          .withValues(alpha: 0.45),
                                      blurRadius: 10,
                                    )
                                  ]
                                : null,
                          ),
                          child: Icon(
                            _escuchando
                                ? Icons.pause_rounded
                                : Icons.mic_none_rounded,
                            color: _escuchando ? Colors.white : faintColor,
                            size: 20,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _inputCtrl,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _enviarMensaje(),
                      style: TextStyle(fontSize: 13.5, color: textColor),
                      decoration: InputDecoration(
                        hintText: _escuchando
                            ? 'Escuchando...'
                            : 'Escribe o usa el micrófono...',
                        hintStyle: TextStyle(fontSize: 12.5, color: faintColor),
                        filled: true,
                        fillColor: bgColor,
                        contentPadding: const EdgeInsets.symmetric(
                            horizontal: 14, vertical: 10),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(color: borderColor),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: BorderSide(color: borderColor),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Material(
                    color: AppTheme.accent,
                    borderRadius: BorderRadius.circular(14),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(14),
                      onTap: _cargando ? null : () => _enviarMensaje(),
                      child: const Padding(
                        padding: EdgeInsets.all(11),
                        child: Icon(Icons.send_rounded,
                            color: Colors.white, size: 20),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildConfirmCard(
    String msgId,
    Map<String, dynamic> conf,
    Color surfaceColor,
    Color borderColor,
    Color textColor,
    Color faintColor,
  ) {
    final tipo = (conf['tipoAccion'] ?? '').toString();
    final esFormularioTarea =
        tipo == 'GESTIONAR_TAREA' || tipo == 'GESTIONAR_PLANTILLA_TAREA';
    final items = conf['items'] as List?;

    return LiquidGlassContainer(
      blur: 14,
      borderRadius: 16,
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(13),
      color: Colors.amber.withValues(alpha: 0.10),
      border: Border.all(color: Colors.amber.withValues(alpha: 0.5), width: 1.3),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.verified_user_outlined,
                  color: Colors.amber, size: 17),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  (conf['titulo'] ?? 'Confirmar acción').toString(),
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w800,
                    color: textColor,
                  ),
                ),
              ),
            ],
          ),
          if ((conf['detalle'] ?? '').toString().isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              (conf['detalle'] ?? '').toString(),
              style: TextStyle(fontSize: 11.5, color: faintColor),
            ),
          ],
          if ((conf['aulaNombre'] ?? '').toString().isNotEmpty ||
              (conf['moduloNombre'] ?? '').toString().isNotEmpty) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: [
                if ((conf['aulaNombre'] ?? '').toString().isNotEmpty)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                    decoration: BoxDecoration(
                      color: surfaceColor,
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: borderColor),
                    ),
                    child: Text(
                      'Aula: ${conf['aulaNombre']}',
                      style: TextStyle(fontSize: 10, color: textColor, fontWeight: FontWeight.w600),
                    ),
                  ),
                if ((conf['moduloNombre'] ?? '').toString().isNotEmpty)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                    decoration: BoxDecoration(
                      color: surfaceColor,
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: borderColor),
                    ),
                    child: Text(
                      'Módulo: ${conf['moduloNombre']}',
                      style: TextStyle(fontSize: 10, color: textColor, fontWeight: FontWeight.w600),
                    ),
                  ),
              ],
            ),
          ],

          if ((conf['tipoAccion'] == 'CREAR_CONVOCATORIA' || conf['tipoAccion'] == 'EDITAR_CONVOCATORIA') && conf['datosConvocatoria'] is Map) ...[
            const SizedBox(height: 10),
            Builder(builder: (_) {
              final dc = conf['datosConvocatoria'] as Map;
              void syncDraft() {
                if (_activeConvocatoriaDraft != null) {
                  _activeConvocatoriaDraft = Map<String, dynamic>.from(dc);
                  SharedPreferences.getInstance().then((p) => p.setString(_draftKey, jsonEncode(_activeConvocatoriaDraft)));
                }
                _guardarCache();
              }
              const tipos = ['FERIA', 'HACKATHON', 'CONCURSO', 'INVESTIGACION'];
              const modalidades = ['GRUPAL', 'INDIVIDUAL'];
              final tipoActual = tipos.contains(dc['tipo']?.toString()) ? dc['tipo'].toString() : 'FERIA';
              final modActual = modalidades.contains(dc['modalidadInscripcion']?.toString()) ? dc['modalidadInscripcion'].toString() : 'GRUPAL';
              final fechaStr = (dc['fechaCierre'] ?? '').toString();

              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  TextFormField(
                    key: ValueKey('conv_${msgId}_titulo'),
                    initialValue: (dc['titulo'] ?? '').toString(),
                    style: TextStyle(fontSize: 12.5, color: textColor),
                    decoration: InputDecoration(
                      labelText: 'Título',
                      labelStyle: TextStyle(fontSize: 11.5, color: faintColor),
                      isDense: true,
                      filled: true,
                      fillColor: surfaceColor,
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                    onChanged: (v) {
                      dc['titulo'] = v;
                      syncDraft();
                    },
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: tipoActual,
                          isDense: true,
                          style: TextStyle(fontSize: 12, color: textColor),
                          dropdownColor: surfaceColor,
                          decoration: InputDecoration(
                            labelText: 'Tipo',
                            labelStyle: TextStyle(fontSize: 11, color: faintColor),
                            isDense: true,
                            filled: true,
                            fillColor: surfaceColor,
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                          ),
                          items: tipos.map((t) => DropdownMenuItem(value: t, child: Text(t, style: const TextStyle(fontSize: 11.5)))).toList(),
                          onChanged: (v) {
                            if (v == null) return;
                            setState(() => dc['tipo'] = v);
                            syncDraft();
                          },
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: modActual,
                          isDense: true,
                          style: TextStyle(fontSize: 12, color: textColor),
                          dropdownColor: surfaceColor,
                          decoration: InputDecoration(
                            labelText: 'Modalidad',
                            labelStyle: TextStyle(fontSize: 11, color: faintColor),
                            isDense: true,
                            filled: true,
                            fillColor: surfaceColor,
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                          ),
                          items: modalidades.map((m) => DropdownMenuItem(value: m, child: Text(m, style: const TextStyle(fontSize: 11.5)))).toList(),
                          onChanged: (v) {
                            if (v == null) return;
                            setState(() => dc['modalidadInscripcion'] = v);
                            syncDraft();
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: InkWell(
                          borderRadius: BorderRadius.circular(10),
                          onTap: () async {
                            final now = DateTime.now();
                            final initial = DateTime.tryParse(fechaStr) ?? now.add(const Duration(days: 14));
                            final picked = await showDatePicker(
                              context: context,
                              initialDate: initial,
                              firstDate: now.subtract(const Duration(days: 30)),
                              lastDate: now.add(const Duration(days: 730)),
                            );
                            if (picked != null) {
                              setState(() {
                                dc['fechaCierre'] = picked.toIso8601String().substring(0, 10);
                              });
                              syncDraft();
                            }
                          },
                          child: InputDecorator(
                            decoration: InputDecoration(
                              labelText: 'Fecha de cierre',
                              labelStyle: TextStyle(fontSize: 11, color: faintColor),
                              isDense: true,
                              filled: true,
                              fillColor: surfaceColor,
                              border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                            ),
                            child: Text(
                              fechaStr.isNotEmpty ? fechaStr.substring(0, fechaStr.length > 10 ? 10 : fechaStr.length) : 'Seleccionar',
                              style: TextStyle(fontSize: 12, color: fechaStr.isNotEmpty ? textColor : faintColor),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextFormField(
                          key: ValueKey('conv_${msgId}_tamano'),
                          initialValue: (dc['tamanoEquipo'] ?? '').toString(),
                          style: TextStyle(fontSize: 12, color: textColor),
                          decoration: InputDecoration(
                            labelText: 'Cupos / Equipos',
                            labelStyle: TextStyle(fontSize: 11, color: faintColor),
                            isDense: true,
                            filled: true,
                            fillColor: surfaceColor,
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                          ),
                          onChanged: (v) {
                            dc['tamanoEquipo'] = v;
                            syncDraft();
                          },
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  TextFormField(
                    key: ValueKey('conv_${msgId}_desc'),
                    initialValue: (dc['descripcion'] ?? '').toString(),
                    maxLines: 2,
                    style: TextStyle(fontSize: 12, color: textColor),
                    decoration: InputDecoration(
                      labelText: 'Descripción',
                      labelStyle: TextStyle(fontSize: 11, color: faintColor),
                      isDense: true,
                      filled: true,
                      fillColor: surfaceColor,
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                    onChanged: (v) {
                      dc['descripcion'] = v;
                      syncDraft();
                    },
                  ),
                  const SizedBox(height: 8),
                  InkWell(
                    borderRadius: BorderRadius.circular(10),
                    onTap: () => _abrirSubmodalPortada(surfaceColor, borderColor, textColor, faintColor),
                    child: Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: surfaceColor,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: Colors.amber.withValues(alpha: 0.5)),
                      ),
                      child: Row(
                        children: [
                          if (_cachedCoverBytes != null)
                            ClipRRect(
                              borderRadius: BorderRadius.circular(8),
                              child: Image.memory(_cachedCoverBytes!, width: 46, height: 36, fit: BoxFit.cover),
                            )
                          else if ((dc['imagenPortada'] ?? '').toString().isNotEmpty)
                            ClipRRect(
                              borderRadius: BorderRadius.circular(8),
                              child: Image.network(dc['imagenPortada'].toString(), width: 46, height: 36, fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) => const Icon(Icons.image_outlined, size: 24, color: Colors.amber)),
                            )
                          else
                            Container(
                              width: 42,
                              height: 36,
                              decoration: BoxDecoration(
                                color: Colors.amber.withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: const Icon(Icons.camera_alt_outlined, color: Colors.amber, size: 20),
                            ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  _cachedCoverName ?? ((dc['imagenPortada'] ?? '').toString().isNotEmpty ? 'Portada actual' : 'Agregar foto de portada'),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: textColor),
                                ),
                                Text(
                                  'Toca para abrir Cámara o Galería (en caché)',
                                  style: TextStyle(fontSize: 10.5, color: faintColor),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              );
            }),
          ],

          if (esFormularioTarea) ...[
            const SizedBox(height: 8),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text('Estado de la tarea',
                    style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w600,
                        color: textColor)),
                Switch.adaptive(
                  value: conf['habilitada'] == true,
                  onChanged: (v) {
                    setState(() => conf['habilitada'] = v);
                    _guardarCache();
                  },
                ),
              ],
            ),
            _dateRow(msgId, 'Apertura', 'fechaHabilitacion',
                (conf['fechaHabilitacion'] ?? '').toString(), surfaceColor, borderColor, textColor, faintColor),
            _dateRow(msgId, 'Entrega límite', 'fechaEntrega',
                (conf['fechaEntrega'] ?? '').toString(), surfaceColor, borderColor, textColor, faintColor),
            _dateRow(msgId, 'Cierre / Corte', 'fechaCorte',
                (conf['fechaCorte'] ?? '').toString(), surfaceColor, borderColor, textColor, faintColor),
          ],

          if (items != null && items.isNotEmpty) ...[
            const SizedBox(height: 8),
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 165),
              child: ListView.builder(
                shrinkWrap: true,
                itemCount: items.length,
                itemBuilder: (_, idx) {
                  final it = Map<String, dynamic>.from(items[idx] as Map);
                  return CheckboxListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    value: it['seleccionado'] == true,
                    onChanged: (val) {
                      setState(() {
                        (items[idx] as Map)['seleccionado'] = val ?? false;
                      });
                      _guardarCache();
                    },
                    title: Text(
                      (it['titulo'] ?? '').toString(),
                      style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: textColor),
                    ),
                    subtitle: Text(
                      (it['subtitulo'] ?? '').toString(),
                      style: TextStyle(fontSize: 10.5, color: faintColor),
                    ),
                  );
                },
              ),
            ),
          ],

          const SizedBox(height: 10),
          if (tipo == 'CREAR_CONVOCATORIA' || tipo == 'EDITAR_CONVOCATORIA')
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.amber.shade700,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: _cargando
                      ? null
                      : () => _confirmarAccion(msgId, conf, estadoOverride: 'PUBLICADA'),
                  child: const Text('Confirmar y Publicar',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                ),
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.amber.shade700,
                    side: BorderSide(color: Colors.amber.shade700),
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: _cargando
                      ? null
                      : () => _confirmarAccion(msgId, conf, estadoOverride: 'BORRADOR'),
                  child: const Text('Guardar Borrador',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                ),
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: _cargando ? null : () => _cancelarAccion(msgId),
                  child: const Text('Cancelar', style: TextStyle(fontSize: 12)),
                ),
              ],
            )
          else
            Row(
              children: [
                Expanded(
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.amber.shade700,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 9),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(10)),
                    ),
                    onPressed:
                        _cargando ? null : () => _confirmarAccion(msgId, conf),
                    child: const Text('Aceptar y Guardar',
                        style:
                            TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                  ),
                ),
                const SizedBox(width: 8),
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: _cargando ? null : () => _cancelarAccion(msgId),
                  child: const Text('Cancelar', style: TextStyle(fontSize: 12)),
                ),
              ],
            ),
        ],
      ),
    );
  }

  Widget _dateRow(
    String msgId,
    String label,
    String campo,
    String valor,
    Color surfaceColor,
    Color borderColor,
    Color textColor,
    Color faintColor,
  ) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: InkWell(
        onTap: () => _seleccionarFechaHora(msgId, campo, valor),
        borderRadius: BorderRadius.circular(9),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          decoration: BoxDecoration(
            color: surfaceColor,
            borderRadius: BorderRadius.circular(9),
            border: Border.all(color: borderColor),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(label, style: TextStyle(fontSize: 11.5, color: faintColor)),
              Text(
                valor.isEmpty ? 'Sin definir (tocar)' : valor.replaceAll('T', ' '),
                style: TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w600,
                    color: textColor),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PdfPreviewPage extends StatefulWidget {
  final String filePath;
  final String titulo;
  final Future<void> Function() onDescargar;

  const _PdfPreviewPage({
    required this.filePath,
    required this.titulo,
    required this.onDescargar,
  });

  @override
  State<_PdfPreviewPage> createState() => _PdfPreviewPageState();
}

class _PdfPreviewPageState extends State<_PdfPreviewPage> {
  int _totalPages = 0;
  int _currentPage = 0;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.titulo,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
            ),
            if (_totalPages > 0)
              Text(
                'Página ${_currentPage + 1} de $_totalPages',
                style: TextStyle(
                  fontSize: 11,
                  color: isDark ? Colors.white70 : Colors.black54,
                ),
              ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Descargar PDF',
            onPressed: () => widget.onDescargar(),
            icon: const Icon(Icons.download_rounded, color: Color(0xFF10B981)),
          ),
        ],
      ),
      body: PDFView(
        filePath: widget.filePath,
        enableSwipe: true,
        swipeHorizontal: false,
        autoSpacing: true,
        pageFling: true,
        nightMode: isDark,
        onRender: (pages) {
          if (mounted) setState(() => _totalPages = pages ?? 0);
        },
        onPageChanged: (page, total) {
          if (mounted) {
            setState(() {
              _currentPage = page ?? 0;
              if (total != null) _totalPages = total;
            });
          }
        },
      ),
    );
  }
}
