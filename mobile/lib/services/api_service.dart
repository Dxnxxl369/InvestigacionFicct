import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import '../config/constants.dart';
import '../models/user_model.dart';
import '../models/convocatoria_model.dart';
import '../models/modulo_model.dart';
import '../models/tarea_model.dart';
import '../models/actividad_grupo_model.dart';
import 'storage_service.dart';

class ApiService {
  static String? _currentBaseUrl;

  static Future<String> initBaseUrl() async {
    final custom = await StorageService.getServerUrl();
    if (custom != null && custom.isNotEmpty) {
      _currentBaseUrl = custom;
      return custom;
    }

    // Auto-detección inteligente: Probar 192.168.3.42, 192.168.0.15, luego localhost, luego 10.0.2.2
    final candidates = [
      AppConstants.apiBaseUrl, // 192.168.3.42:8080/api
      'http://192.168.0.15:8080/api',
      AppConstants.apiBaseUrlWeb, // localhost:8080/api
      AppConstants.apiBaseUrlEmulator, // 10.0.2.2:8080/api
    ];

    for (final candidate in candidates) {
      try {
        final res = await http.get(Uri.parse('$candidate/public/convocatorias')).timeout(const Duration(milliseconds: 1500));
        if (res.statusCode == 200) {
          _currentBaseUrl = candidate;
          await StorageService.saveServerUrl(candidate);
          return candidate;
        }
      } catch (_) {}
    }

    // Si ninguno respondió en el timeout, fallback al estándar de red local
    if (kIsWeb || defaultTargetPlatform == TargetPlatform.windows) {
      _currentBaseUrl = AppConstants.apiBaseUrlWeb;
    } else {
      _currentBaseUrl = AppConstants.apiBaseUrl;
    }
    return _currentBaseUrl!;
  }

  static String get baseUrl {
    if (_currentBaseUrl != null) return _currentBaseUrl!;
    if (kIsWeb || defaultTargetPlatform == TargetPlatform.windows) {
      return AppConstants.apiBaseUrlWeb;
    }
    return AppConstants.apiBaseUrl;
  }

  static Future<void> setBaseUrl(String url) async {
    _currentBaseUrl = url.trim();
    await StorageService.saveServerUrl(_currentBaseUrl!);
  }

  static String? resolveFileUrl(String? path) {
    if (path == null || path.trim().isEmpty) return null;
    final trimmed = path.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
    final host = baseUrl.replaceAll(RegExp(r'/api/?$'), '');
    final cleanPath = trimmed.startsWith('/') ? trimmed : '/$trimmed';
    return '$host$cleanPath';
  }

  static Future<bool> testConnection([String? urlToTest]) async {
    final targetUrl = urlToTest ?? baseUrl;
    try {
      final res = await http.get(
        Uri.parse('$targetUrl/public/convocatorias'),
      ).timeout(const Duration(seconds: 3));
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  static Future<Map<String, String>> _headers() async {
    final token = await StorageService.getToken();
    final headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }
    return headers;
  }

  // HU-02: Login Real contra PostgreSQL
  static Future<Map<String, dynamic>> login(String email, String password, [String? fcmToken]) async {
    try {
      final Map<String, dynamic> body = {
        'email': email.trim().toLowerCase(),
        'password': password,
      };
      if (fcmToken != null && fcmToken.isNotEmpty) {
        body['fcmToken'] = fcmToken;
      }
      final res = await http.post(
        Uri.parse('$baseUrl/auth/login'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 25));

      if (res.statusCode == 200) {
        final data = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        final token = data['token'] as String;
        final user = UserModel.fromJson(data);
        await StorageService.saveToken(token);
        await StorageService.saveUser(user);
        return {'success': true, 'user': user};
      } else {
        return {'success': false, 'error': 'Credenciales incorrectas (Código ${res.statusCode})'};
      }
    } catch (e) {
      return {'success': false, 'error': 'No se pudo conectar al servidor ($baseUrl). Verifica que tu PC y celular estén en la misma red Wi-Fi.'};
    }
  }

  // Actualizar Perfil Real
  static Future<UserModel> updateProfile({
    String? registroUniversitario,
    String? celular,
    String? fotoPerfil,
    String? descripcion,
    bool? ocultarCursos,
  }) async {
    final headers = await _headers();
    final body = <String, dynamic>{};
    if (registroUniversitario != null) body['registroUniversitario'] = registroUniversitario;
    if (celular != null) body['celular'] = celular;
    if (fotoPerfil != null) body['fotoPerfil'] = fotoPerfil;
    if (descripcion != null) body['descripcion'] = descripcion;
    if (ocultarCursos != null) body['ocultarCursos'] = ocultarCursos;

    final res = await http.put(
      Uri.parse('$baseUrl/auth/me'),
      headers: headers,
      body: jsonEncode(body),
    ).timeout(const Duration(seconds: 5));

    if (res.statusCode == 200) {
      final data = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      final updated = UserModel.fromJson(data);
      await StorageService.saveUser(updated);
      return updated;
    }

    final currentUser = await StorageService.getUser();
    if (currentUser != null) {
      final updated = currentUser.copyWith(
        fotoPerfil: fotoPerfil,
        descripcion: descripcion,
        ocultarCursos: ocultarCursos,
      );
      await StorageService.saveUser(updated);
      return updated;
    }
    throw Exception('Error al actualizar el perfil');
  }

  // Obtener Convocatorias (Si está autenticado como ADMIN o DOCENTE, consulta /convocatorias/admin para ver todas incluidas las recién creadas en borrador)
  static Future<List<ConvocatoriaModel>> getConvocatorias() async {
    try {
      final user = await StorageService.getUser();
      final token = await StorageService.getToken();
      // El listado con borradores y convocatorias no publicadas es exclusivo del ADMIN
      if (user?.rol == 'ADMIN' && token != null && token.isNotEmpty) {
        final headers = await _headers();
        final res = await http.get(
          Uri.parse('$baseUrl/convocatorias/admin'),
          headers: headers,
        ).timeout(const Duration(seconds: 6));

        if (res.statusCode == 200) {
          final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
          return list.map((item) => ConvocatoriaModel.fromJson(item as Map<String, dynamic>)).toList();
        }
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener convocatorias admin: $e');
    }

    // Para Estudiantes, Docentes y visitantes: solo convocatorias publicadas
    return getConvocatoriasPublicas();
  }

  // Obtener Convocatorias Públicas Reales (PostgreSQL)
  static Future<List<ConvocatoriaModel>> getConvocatoriasPublicas() async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/public/convocatorias'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((item) => ConvocatoriaModel.fromJson(item as Map<String, dynamic>)).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener convocatorias públicas: $e');
    }
    return [];
  }

  // Obtener Mis Cursos / Áreas Reales de la BD (según el usuario autenticado)
  static Future<List<ConvocatoriaModel>> getMisAreas() async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/convocatorias/mis-areas'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((item) => ConvocatoriaModel.fromJson(item as Map<String, dynamic>)).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener mis áreas: $e');
    }
    return [];
  }

  // Obtener Detalle de Convocatoria por ID (PostgreSQL)
  static Future<ConvocatoriaModel?> getConvocatoriaDetalle(int id) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/convocatorias/$id'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final data = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        return ConvocatoriaModel.fromJson(data);
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener detalle de convocatoria $id: $e');
    }
    return null;
  }

  // Admin: Archivar Convocatoria / Área en PostgreSQL
  static Future<bool> archivarConvocatoria(int convocatoriaId) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/archivar'),
        headers: headers,
      ).timeout(const Duration(seconds: 8));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al archivar convocatoria $convocatoriaId: $e');
      return false;
    }
  }

  // Admin: Eliminar definitivamente Convocatoria / Área en PostgreSQL
  static Future<Map<String, dynamic>> eliminarConvocatoria(int convocatoriaId, {bool forzar = false}) async {
    try {
      final headers = await _headers();
      final res = await http.delete(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId?forzar=$forzar'),
        headers: headers,
      ).timeout(const Duration(seconds: 10));

      if (res.statusCode == 200 || res.statusCode == 204) {
        return {'success': true};
      }
      if (res.statusCode == 409) {
        final body = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        return {
          'success': false,
          'tieneDatos': true,
          'totalParticipantes': body['totalParticipantes'] ?? 0,
          'totalTareas': body['totalTareas'] ?? 0,
          'error': body['error'] ?? 'El área contiene participantes o tareas.',
        };
      }
      final body = jsonDecode(utf8.decode(res.bodyBytes));
      return {
        'success': false,
        'error': body is Map ? body['error'] ?? 'Error al eliminar área' : 'Error al eliminar área',
      };
    } catch (e) {
      debugPrint('[ApiService] Error al eliminar convocatoria $convocatoriaId: $e');
      return {'success': false, 'error': e.toString()};
    }
  }

  // Inscribirse en Convocatoria / Área (PostgreSQL)
  static Future<bool> inscribirseConvocatoria(int convocatoriaId, {String? nombreEquipo}) async {
    try {
      final headers = await _headers();
      final body = <String, dynamic>{};
      if (nombreEquipo != null && nombreEquipo.trim().isNotEmpty) {
        body['nombreEquipo'] = nombreEquipo.trim();
      }

      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/inscribirse'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200 || res.statusCode == 201;
    } catch (e) {
      debugPrint('[ApiService] Error al inscribirse en convocatoria $convocatoriaId: $e');
      return false;
    }
  }

  static Future<Map<String, dynamic>> inscribirFeria(int convocatoriaId, Map<String, dynamic> proyecto) async {
    try {
      final headers = await _headers();
      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/inscribirse'),
        headers: headers,
        body: jsonEncode({'feriaProyecto': proyecto}),
      ).timeout(const Duration(seconds: 15));
      final body = jsonDecode(utf8.decode(res.bodyBytes));
      if (res.statusCode == 201) return {'success': true};
      return {'success': false, 'error': body is Map ? body['error'] ?? 'No se pudo enviar la postulación.' : 'No se pudo enviar la postulación.'};
    } catch (e) {
      return {'success': false, 'error': e.toString()};
    }
  }

  static Future<Map<String, dynamic>?> buscarIntegranteFeria(int convocatoriaId, String correo) async {
    try {
      final headers = await _headers();
      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/buscar-integrante-feria'),
        headers: headers,
        body: jsonEncode({'correo': correo.trim().toLowerCase()}),
      ).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
    } catch (e) {
      debugPrint('[ApiService] Error al buscar integrante de Feria: $e');
    }
    return null;
  }

  static Future<List<Map<String, dynamic>>> getPostulacionesFeria(int convocatoriaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/postulaciones-feria'),
        headers: headers,
      ).timeout(const Duration(seconds: 8));
      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((e) => e as Map<String, dynamic>).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al cargar equipos de Feria: $e');
    }
    return [];
  }

  static Future<bool> cambiarCodigoEquipoFeria(int convocatoriaId, int postulacionId, String codigo) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/postulaciones-feria/$postulacionId/codigo-equipo'),
        headers: headers,
        body: jsonEncode({'codigoEquipo': codigo}),
      ).timeout(const Duration(seconds: 8));
      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al cambiar código de equipo: $e');
      return false;
    }
  }

  static Future<bool> responderPostulacionFeria(int convocatoriaId, int postulacionId, bool admitir) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/postulaciones-feria/$postulacionId/responder'),
        headers: headers,
        body: jsonEncode({'admitir': admitir}),
      ).timeout(const Duration(seconds: 8));
      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al revisar equipo de Feria: $e');
      return false;
    }
  }

  // Declinar / Cancelar postulación
  static Future<bool> declinarSolicitud(int convocatoriaId) async {
    try {
      final headers = await _headers();
      final res = await http.delete(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/declinar-solicitud'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al declinar solicitud: $e');
      return false;
    }
  }

  // Obtener Participantes / Solicitudes Reales de una Convocatoria (Docente / Admin)
  static Future<List<Map<String, dynamic>>> getParticipantes(int convocatoriaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/participantes'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((item) => item as Map<String, dynamic>).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener participantes de convocatoria $convocatoriaId: $e');
    }
    return [];
  }

  // Docente/Admin: Admitir Solicitud de Inscripción (Persiste en PostgreSQL)
  static Future<bool> admitirParticipante(int convocatoriaId, int participanteId) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/participantes/$participanteId/admitir'),
        headers: headers,
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al admitir participante $participanteId: $e');
      return false;
    }
  }

  // Docente/Admin: Rechazar Solicitud de Inscripción (Persiste en PostgreSQL)
  static Future<bool> rechazarParticipante(int convocatoriaId, int participanteId, {String? motivo}) async {
    try {
      final headers = await _headers();
      final body = {
        'accion': 'RECHAZAR',
        if (motivo != null && motivo.isNotEmpty) 'motivo': motivo,
      };

      final res = await http.put(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/participantes/$participanteId/rechazar'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al rechazar participante $participanteId: $e');
      return false;
    }
  }

  // Docente/Admin: Responder solicitudes en lote (Admitir o Rechazar)
  static Future<Map<String, dynamic>> responderLote(
    int convocatoriaId,
    List<int> participanteIds,
    String accion, {
    String? motivo,
  }) async {
    try {
      final headers = await _headers();
      final body = {
        'participanteIds': participanteIds,
        'accion': accion,
        if (motivo != null && motivo.isNotEmpty) 'motivo': motivo,
      };

      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/participantes/responder-lote'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 8));

      if (res.statusCode == 200) {
        return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      } else {
        try {
          final err = jsonDecode(utf8.decode(res.bodyBytes));
          return {'procesados': 0, 'errores': [err['error'] ?? 'Error ${res.statusCode}']};
        } catch (_) {
          return {'procesados': 0, 'errores': ['Error ${res.statusCode}']};
        }
      }
    } catch (e) {
      debugPrint('[ApiService] Error al responder en lote: $e');
      return {'procesados': 0, 'errores': [e.toString()]};
    }
  }

  // Admin/Docente: Asignar / Designar Docente o Jurado a la Convocatoria
  static Future<bool> designarParticipante(int convocatoriaId, {required int usuarioId, required String rol}) async {
    try {
      final headers = await _headers();
      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/participantes'),
        headers: headers,
        body: jsonEncode({
          'usuarioId': usuarioId,
          'rol': rol,
        }),
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200 || res.statusCode == 201;
    } catch (e) {
      debugPrint('[ApiService] Error al designar participante en convocatoria $convocatoriaId: $e');
      return false;
    }
  }

  static Future<Map<String, dynamic>> getJuradosConvocatoria(int convocatoriaId) async {
    final headers = await _headers();
    final res = await http.get(Uri.parse('$baseUrl/convocatorias/$convocatoriaId/jurados'),
        headers: headers).timeout(const Duration(seconds: 8));
    if (res.statusCode != 200) throw Exception('No se pudieron cargar los jurados');
    return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
  }

  static Future<void> crearYAnadirJurado(int convocatoriaId, {
    required String nombre,
    required String apellido,
    required String correo,
    required String contrasena,
  }) async {
    final headers = await _headers();
    final res = await http.post(
      Uri.parse('$baseUrl/convocatorias/$convocatoriaId/jurados'),
      headers: headers,
      body: jsonEncode({
        'nombre': nombre.trim(),
        'apellido': apellido.trim(),
        'correo': correo.trim().toLowerCase(),
        'contrasena': contrasena,
      }),
    ).timeout(const Duration(seconds: 8));
    if (res.statusCode != 201) {
      String mensaje = 'No se pudo crear el jurado';
      try {
        final error = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        mensaje = (error['message'] ?? error['error'] ?? mensaje).toString();
      } catch (_) {}
      throw Exception(mensaje);
    }
  }

  static Future<void> guardarAsignacionJurado(int convocatoriaId, int participanteId,
      {required bool todos, required List<int> proyectoIds}) async {
    final headers = await _headers();
    final res = await http.put(
      Uri.parse('$baseUrl/convocatorias/$convocatoriaId/jurados/$participanteId/asignacion'),
      headers: headers,
      body: jsonEncode({'todos': todos, 'proyectoIds': proyectoIds}),
    ).timeout(const Duration(seconds: 8));
    if (res.statusCode != 200) throw Exception('No se pudo guardar la asignación');
  }

  // Jurado: Listar proyectos/grupos asignados al jurado autenticado
  static Future<List<Map<String, dynamic>>> getMisGruposJurado() async {
    final headers = await _headers();
    final res = await http
        .get(Uri.parse('$baseUrl/jurado/grupos'), headers: headers)
        .timeout(const Duration(seconds: 10));
    if (res.statusCode == 200) {
      return (jsonDecode(utf8.decode(res.bodyBytes)) as List)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
    }
    String msg = 'No se pudieron cargar los proyectos asignados.';
    try {
      final body = jsonDecode(utf8.decode(res.bodyBytes));
      if (body is Map && body['error'] != null) msg = body['error'].toString();
    } catch (_) {}
    throw Exception(msg);
  }

  // Jurado: Detalle de grupo/proyecto con tareas visibles y rúbrica
  static Future<Map<String, dynamic>> getDetalleGrupoJurado(
    int convocatoriaId,
    String tipo,
    int proyectoId,
  ) async {
    final headers = await _headers();
    final res = await http
        .get(
          Uri.parse('$baseUrl/jurado/convocatorias/$convocatoriaId/grupos/$tipo/$proyectoId'),
          headers: headers,
        )
        .timeout(const Duration(seconds: 12));
    if (res.statusCode == 200) {
      return Map<String, dynamic>.from(jsonDecode(utf8.decode(res.bodyBytes)) as Map);
    }
    String msg = 'No se pudo cargar el detalle del proyecto.';
    try {
      final body = jsonDecode(utf8.decode(res.bodyBytes));
      if (body is Map && body['error'] != null) msg = body['error'].toString();
    } catch (_) {}
    throw Exception(msg);
  }

  // Jurado: Enviar evaluación definitiva con rúbrica
  static Future<Map<String, dynamic>> enviarEvaluacionJurado(
    int convocatoriaId,
    String tipo,
    int proyectoId, {
    required Map<String, String> valores,
    String? comentarios,
    dynamic formularioRevision,
  }) async {
    final headers = await _headers();
    final res = await http
        .post(
          Uri.parse('$baseUrl/jurado/convocatorias/$convocatoriaId/grupos/$tipo/$proyectoId/evaluacion'),
          headers: headers,
          body: jsonEncode({
            'valores': valores,
            'comentarios': comentarios ?? '',
            if (formularioRevision != null) 'formularioRevision': formularioRevision,
          }),
        )
        .timeout(const Duration(seconds: 12));
    if (res.statusCode == 200 || res.statusCode == 201) {
      return Map<String, dynamic>.from(jsonDecode(utf8.decode(res.bodyBytes)) as Map);
    }
    String msg = 'No se pudo enviar la evaluación.';
    try {
      final body = jsonDecode(utf8.decode(res.bodyBytes));
      if (body is Map && body['error'] != null) msg = body['error'].toString();
    } catch (_) {}
    throw Exception(msg);
  }

  // Admin/Docente: Remover / Dar de baja a un participante (docente, jurado o estudiante)
  static Future<bool> removerParticipante(int convocatoriaId, int participanteId) async {
    try {
      final headers = await _headers();
      final res = await http.delete(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/participantes/$participanteId'),
        headers: headers,
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200 || res.statusCode == 204;
    } catch (e) {
      debugPrint('[ApiService] Error al remover participante $participanteId: $e');
      return false;
    }
  }

  // Obtener Módulos y Tareas Reales de un Curso (PostgreSQL)
  static Future<List<ModuloModel>> getModulos(int convocatoriaId) async {
    try {
      final headers = await _headers();

      // 1. Obtener módulos reales
      final resMod = await http.get(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/modulos'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      // 2. Obtener tareas reales
      final resTar = await http.get(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/tareas'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      List<TareaModel> todasLasTareas = [];
      if (resTar.statusCode == 200) {
        final rawTareas = jsonDecode(utf8.decode(resTar.bodyBytes)) as List<dynamic>;
        todasLasTareas = rawTareas.map((t) => TareaModel.fromJson(t as Map<String, dynamic>)).toList();
      }

      List<ModuloModel> modulos = [];
      if (resMod.statusCode == 200) {
        final rawModulos = jsonDecode(utf8.decode(resMod.bodyBytes)) as List<dynamic>;
        modulos = rawModulos.map((m) {
          final mJson = m as Map<String, dynamic>;
          final mId = mJson['id'] as int? ?? 0;
          final tareasDelModulo = todasLasTareas.where((t) => t.moduloId == mId).toList();

          return ModuloModel(
            id: mId,
            titulo: mJson['titulo'] as String? ?? 'Módulo',
            descripcion: mJson['descripcion'] as String? ?? '',
            imagenPortada: mJson['imagenUrl'] as String?,
            orden: mJson['orden'] as int? ?? 0,
            tareas: tareasDelModulo,
          );
        }).toList();
      }

      // Tareas que no tienen módulo asignado (ej. tareas sueltas de la materia)
      final tareasSinModulo = todasLasTareas.where((t) => t.moduloId == null || !modulos.any((m) => m.id == t.moduloId)).toList();
      if (tareasSinModulo.isNotEmpty) {
        modulos.insert(
          0,
          ModuloModel(
            id: 0,
            titulo: 'Actividades Generales del Curso',
            descripcion: 'Tareas y entregables del área académica',
            orden: 0,
            tareas: tareasSinModulo,
          ),
        );
      }

      return modulos;
    } catch (e) {
      debugPrint('[ApiService] Error al obtener módulos y tareas reales de $convocatoriaId: $e');
    }
    return [];
  }

  // Docente / Admin: Crear Módulo en PostgreSQL con parámetros completos
  static Future<bool> crearModulo(
    int convocatoriaId, {
    required String titulo,
    String? plantilla,
    String? descripcion,
    int orden = 1,
    String? imagenUrl,
  }) async {
    try {
      final headers = await _headers();
      final body = {
        'titulo': titulo.trim(),
        if (plantilla != null) 'plantilla': plantilla,
        'descripcion': descripcion?.trim() ?? '',
        'orden': orden,
        'activo': true,
        if (imagenUrl != null && imagenUrl.trim().isNotEmpty) 'imagenUrl': imagenUrl.trim(),
      };

      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/modulos'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200 || res.statusCode == 201;
    } catch (e) {
      debugPrint('[ApiService] Error al crear módulo: $e');
      return false;
    }
  }

  // Docente / Admin: Actualizar Módulo en PostgreSQL
  static Future<bool> actualizarModulo(
    int moduloId, {
    required String titulo,
    String? descripcion,
    int orden = 1,
    String? imagenUrl,
    bool activo = true,
  }) async {
    try {
      final headers = await _headers();
      final body = {
        'titulo': titulo.trim(),
        'descripcion': descripcion?.trim() ?? '',
        'orden': orden,
        'activo': activo,
        if (imagenUrl != null && imagenUrl.trim().isNotEmpty) 'imagenUrl': imagenUrl.trim(),
      };

      final res = await http.put(
        Uri.parse('$baseUrl/modulos/$moduloId'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al actualizar módulo $moduloId: $e');
      return false;
    }
  }

  // Docente / Admin: Eliminar Módulo en PostgreSQL
  static Future<bool> eliminarModulo(int moduloId) async {
    try {
      final headers = await _headers();
      final res = await http.delete(
        Uri.parse('$baseUrl/modulos/$moduloId'),
        headers: headers,
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200 || res.statusCode == 204;
    } catch (e) {
      debugPrint('[ApiService] Error al eliminar módulo $moduloId: $e');
      return false;
    }
  }

  // Docente / Admin: Crear Tarea Académica en PostgreSQL
  static Future<bool> crearTarea(int convocatoriaId, Map<String, dynamic> data) async {
    try {
      final headers = await _headers();
      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/tareas'),
        headers: headers,
        body: jsonEncode(data),
      ).timeout(const Duration(seconds: 8));

      return res.statusCode == 200 || res.statusCode == 201;
    } catch (e) {
      debugPrint('[ApiService] Error al crear tarea: $e');
      return false;
    }
  }

  // Docente / Admin: Actualizar Tarea Académica en PostgreSQL
  static Future<bool> actualizarTarea(int tareaId, Map<String, dynamic> data) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/tareas/$tareaId'),
        headers: headers,
        body: jsonEncode(data),
      ).timeout(const Duration(seconds: 8));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al actualizar tarea $tareaId: $e');
      return false;
    }
  }

  // Docente / Admin: Alternar estado de habilitación de tarea
  static Future<bool> toggleHabilitarTarea(int tareaId) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/tareas/$tareaId/habilitar'),
        headers: headers,
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al alternar habilitación de tarea $tareaId: $e');
      return false;
    }
  }

  // Docente / Admin: Alternar publicación en Biblioteca de una tarea al finalizar
  static Future<bool?> togglePublicarBibliotecaTarea(int tareaId) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/tareas/$tareaId/biblioteca'),
        headers: headers,
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 200) {
        final body = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        return body['publicarEnBiblioteca'] == true;
      }
      return null;
    } catch (e) {
      debugPrint('[ApiService] Error al alternar biblioteca en tarea $tareaId: $e');
      return null;
    }
  }

  // Docente / Admin: Alternar portada en Biblioteca de una tarea al finalizar
  static Future<bool?> togglePortadaBibliotecaTarea(int tareaId) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/tareas/$tareaId/portada-biblioteca'),
        headers: headers,
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 200) {
        final body = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        return body['portadaBiblioteca'] == true;
      }
      return null;
    } catch (e) {
      debugPrint('[ApiService] Error al alternar portada en tarea $tareaId: $e');
      return null;
    }
  }

  // Docente / Admin: Eliminar Tarea en PostgreSQL
  static Future<Map<String, dynamic>> eliminarTarea(int tareaId, {bool forzar = false}) async {
    try {
      final headers = await _headers();
      final res = await http.delete(
        Uri.parse('$baseUrl/tareas/$tareaId?forzar=$forzar'),
        headers: headers,
      ).timeout(const Duration(seconds: 8));

      if (res.statusCode == 200 || res.statusCode == 204) {
        return {'success': true};
      }
      if (res.statusCode == 409) {
        final body = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        return {
          'success': false,
          'tieneEntregas': true,
          'totalEntregas': body['totalEntregas'] ?? 0,
          'error': body['error'] ?? 'La tarea tiene entregas registradas.',
        };
      }
      final body = jsonDecode(utf8.decode(res.bodyBytes));
      return {
        'success': false,
        'error': body is Map ? body['error'] ?? 'Error al eliminar tarea' : 'Error al eliminar tarea',
      };
    } catch (e) {
      debugPrint('[ApiService] Error al eliminar tarea $tareaId: $e');
      return {'success': false, 'error': e.toString()};
    }
  }

  // Docente / Admin: Crear Actividad de Selección de Grupo (Group Choice)
  static Future<bool> crearActividadGrupo(int convocatoriaId, Map<String, dynamic> data) async {
    try {
      final headers = await _headers();
      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/actividades-grupo'),
        headers: headers,
        body: jsonEncode(data),
      ).timeout(const Duration(seconds: 8));

      return res.statusCode == 200 || res.statusCode == 201;
    } catch (e) {
      debugPrint('[ApiService] Error al crear actividad de grupo: $e');
      return false;
    }
  }

  // Docente / Admin: Actualizar Actividad de Selección de Grupo (Group Choice)
  static Future<bool> actualizarActividadGrupo(int convocatoriaId, int actividadId, Map<String, dynamic> data) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/actividades-grupo/$actividadId'),
        headers: headers,
        body: jsonEncode(data),
      ).timeout(const Duration(seconds: 8));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al actualizar actividad de grupo $actividadId: $e');
      return false;
    }
  }

  // Docente / Admin: Generar Lote Automático de Grupos
  static Future<bool> generarLoteGrupos(
    int convocatoriaId, {
    required String prefijo,
    required int cantidad,
    required int capacidadMaxima,
    int? actividadGrupoId,
  }) async {
    try {
      final headers = await _headers();
      final body = {
        'prefijo': prefijo.trim(),
        'cantidad': cantidad,
        'capacidadMaxima': capacidadMaxima,
        if (actividadGrupoId != null) 'actividadGrupoId': actividadGrupoId,
      };

      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/grupos/generar-lote'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 8));

      return res.statusCode == 200 || res.statusCode == 201;
    } catch (e) {
      debugPrint('[ApiService] Error al generar lote de grupos: $e');
      return false;
    }
  }

  // Obtener Tareas Reales de Convocatoria (PostgreSQL)
  static Future<List<TareaModel>> getTareas(int convocatoriaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/tareas'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((item) => TareaModel.fromJson(item as Map<String, dynamic>)).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener tareas de $convocatoriaId: $e');
    }
    return [];
  }

  // Obtener Tarea por ID con Rúbrica completa y detalles (PostgreSQL)
  static Future<TareaModel?> getTareaById(int tareaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/tareas/$tareaId'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final data = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        return TareaModel.fromJson(data);
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener tarea $tareaId: $e');
    }
    return null;
  }

  // Estudiante: Entregar Tarea en PostgreSQL
  static Future<bool> entregarTarea(
    int tareaId, {
    String? comentario,
    String? nombreArchivo,
    String? archivoUrl,
    int? grupoId,
    int? feriaPostulacionId,
  }) async {
    try {
      final headers = await _headers();
      final body = {
        'nombreArchivo': nombreArchivo ?? 'entrega_estudiante.pdf',
        'archivoUrl': archivoUrl ?? '/api/uploads/entrega_${DateTime.now().millisecondsSinceEpoch}.pdf',
        if (comentario != null && comentario.isNotEmpty) 'comentarioEstudiante': comentario,
        if (grupoId != null) 'grupoId': grupoId,
        if (feriaPostulacionId != null) 'feriaPostulacionId': feriaPostulacionId,
      };

      final res = await http.post(
        Uri.parse('$baseUrl/tareas/$tareaId/entregar'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al entregar tarea $tareaId: $e');
      return false;
    }
  }

  // Docente: Obtener todas las entregas reales para SpeedGrader (PostgreSQL)
  static Future<List<Map<String, dynamic>>> getEntregasPorTarea(int tareaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/tareas/$tareaId/entregas'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((item) => item as Map<String, dynamic>).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener entregas de tarea $tareaId: $e');
    }
    return [];
  }

  // Docente: Calificar Entrega en SpeedGrader (Persiste en PostgreSQL)
  static Future<Map<String, dynamic>> calificarEntrega(
    int entregaId, {
    required double calificacion,
    String? retroalimentacion,
  }) async {
    try {
      final headers = await _headers();
      final body = {
        'calificacion': calificacion,
        'retroalimentacion': retroalimentacion ?? '',
      };

      final res = await http.post(
        Uri.parse('$baseUrl/entregas/$entregaId/calificar'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 200) {
        return {
          'ok': true,
          'data': jsonDecode(utf8.decode(res.bodyBytes)),
        };
      } else {
        try {
          final err = jsonDecode(utf8.decode(res.bodyBytes));
          return {'ok': false, 'error': err['error'] ?? 'Error ${res.statusCode}'};
        } catch (_) {
          return {'ok': false, 'error': 'Error ${res.statusCode}'};
        }
      }
    } catch (e) {
      debugPrint('[ApiService] Error al calificar entrega $entregaId: $e');
      return {'ok': false, 'error': e.toString()};
    }
  }

  // Docente: Calificar Entrega evaluando criterios de rúbrica
  static Future<Map<String, dynamic>> calificarEntregaConRubrica(
    int entregaId, {
    required List<Map<String, dynamic>> puntajesCriterios,
    String? retroalimentacion,
  }) async {
    try {
      final headers = await _headers();
      final body = {
        'puntajesCriterios': puntajesCriterios,
        if (retroalimentacion != null) 'retroalimentacion': retroalimentacion,
      };

      final res = await http.post(
        Uri.parse('$baseUrl/entregas/$entregaId/calificar'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 200) {
        return {
          'ok': true,
          'data': jsonDecode(utf8.decode(res.bodyBytes)),
        };
      } else {
        try {
          final err = jsonDecode(utf8.decode(res.bodyBytes));
          return {'ok': false, 'error': err['error'] ?? 'Error ${res.statusCode}'};
        } catch (_) {
          return {'ok': false, 'error': 'Error ${res.statusCode}'};
        }
      }
    } catch (e) {
      debugPrint('[ApiService] Error al calificar con rúbrica entrega $entregaId: $e');
      return {'ok': false, 'error': e.toString()};
    }
  }

  // Docente/Jurado/Admin: Obtener Seguimiento completo de Tarea (todos los estudiantes, con/sin entrega)
  static Future<Map<String, dynamic>?> getSeguimientoTarea(int tareaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/tareas/$tareaId/seguimiento'),
        headers: headers,
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 200) {
        return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener seguimiento de tarea $tareaId: $e');
    }
    return null;
  }

  // Estudiante: Obtener "Mis Tareas" ordenadas cronológicamente con estados
  static Future<List<Map<String, dynamic>>> getMisTareas() async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/tareas/mis-tareas'),
        headers: headers,
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener mis tareas: $e');
    }
    return [];
  }

  // Estudiante/Docente: Historial de versiones y reintentos de una entrega
  static Future<List<Map<String, dynamic>>> getHistorialEntrega(int entregaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/entregas/$entregaId/historial'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener historial de entrega $entregaId: $e');
    }
    return [];
  }

  // Docente/Admin: Exportar notas de tarea a CSV
  static Future<String?> exportarNotasTarea(int tareaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/tareas/$tareaId/export-notas'),
        headers: headers,
      ).timeout(const Duration(seconds: 8));

      if (res.statusCode == 200) {
        return utf8.decode(res.bodyBytes);
      }
    } catch (e) {
      debugPrint('[ApiService] Error al exportar notas de tarea $tareaId: $e');
    }
    return null;
  }

  // Docente/Admin: Exportar libro de calificaciones del área a CSV
  static Future<String?> exportarNotasConvocatoria(int convocatoriaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/export-notas'),
        headers: headers,
      ).timeout(const Duration(seconds: 8));

      if (res.statusCode == 200) {
        return utf8.decode(res.bodyBytes);
      }
    } catch (e) {
      debugPrint('[ApiService] Error al exportar libro de notas de convocatoria $convocatoriaId: $e');
    }
    return null;
  }

  // Docente/Admin: Exportar CSV de proyectos evaluados por jurados (promedio)
  static Future<String?> exportarEvaluacionesJuradosCsv(int convocatoriaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/jurados/exportar-csv'),
        headers: headers,
      ).timeout(const Duration(seconds: 10));

      if (res.statusCode == 200) {
        return utf8.decode(res.bodyBytes);
      }
    } catch (e) {
      debugPrint('[ApiService] Error al exportar evaluaciones de jurados $convocatoriaId: $e');
    }
    return null;
  }

  // Docente/Admin: Obtener análisis IA guardados de una entrega
  static Future<List<Map<String, dynamic>>> getAnalisisIaEntrega(int entregaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/entregas/$entregaId/analisis-ia'),
        headers: headers,
      ).timeout(const Duration(seconds: 10));

      if (res.statusCode == 200) {
        final decoded = jsonDecode(utf8.decode(res.bodyBytes));
        if (decoded is List) {
          return decoded.cast<Map<String, dynamic>>();
        }
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener análisis IA de entrega $entregaId: $e');
    }
    return [];
  }

  // Docente/Admin: Ejecutar detección de IA en un archivo PDF/DOCX de una entrega
  static Future<Map<String, dynamic>> detectarIaEntrega(int entregaId, int archivoIndice) async {
    final headers = await _headers();
    final res = await http.post(
      Uri.parse('$baseUrl/entregas/$entregaId/analisis-ia/$archivoIndice'),
      headers: headers,
    ).timeout(const Duration(seconds: 45));

    final bodyText = utf8.decode(res.bodyBytes);
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return Map<String, dynamic>.from(jsonDecode(bodyText) as Map);
    }
    String msg = 'No se pudo analizar el documento (${res.statusCode}).';
    try {
      final err = jsonDecode(bodyText);
      if (err is Map && err['error'] != null) msg = err['error'].toString();
    } catch (_) {}
    throw Exception(msg);
  }

  // ==========================================
  // ACTIVIDADES DE SELECCIÓN DE GRUPO (MOODLE)
  // ==========================================

  // Listar actividades de elección de grupo en un área
  static Future<List<ActividadGrupoModel>> getActividadesGrupo(int convocatoriaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/actividades-grupo'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((item) => ActividadGrupoModel.fromJson(item as Map<String, dynamic>)).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener actividades de grupo de $convocatoriaId: $e');
    }
    return [];
  }

  // Estudiante: Elegir grupo en una actividad (Moodle Choice)
  static Future<ActividadGrupoModel?> elegirGrupo(int convocatoriaId, int actividadId, int grupoId) async {
    try {
      final headers = await _headers();
      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/actividades-grupo/$actividadId/elegir'),
        headers: headers,
        body: jsonEncode({'grupoId': grupoId}),
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 200) {
        final data = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        return ActividadGrupoModel.fromJson(data);
      }
    } catch (e) {
      debugPrint('[ApiService] Error al elegir grupo $grupoId en act $actividadId: $e');
    }
    return null;
  }

  // Estudiante: Anular su elección de grupo
  static Future<bool> anularEleccionGrupo(int convocatoriaId, int actividadId) async {
    try {
      final headers = await _headers();
      final res = await http.delete(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/actividades-grupo/$actividadId/elegir'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al anular eleccion de grupo en act $actividadId: $e');
      return false;
    }
  }

  // ==========================================
  // GESTIÓN DE GRUPOS & EQUIPOS EN ÁREA (DOCENTE / ADMIN)
  // ==========================================

  // Obtener resumen de grupos y métricas del área
  static Future<Map<String, dynamic>?> getGruposArea(int convocatoriaId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/grupos'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener grupos del area $convocatoriaId: $e');
    }
    return null;
  }

  // Docente/Admin: Crear nuevo grupo
  static Future<GrupoModel?> crearGrupo(
    int convocatoriaId, {
    required String nombre,
    String? descripcion,
    int? capacidadMaxima,
    int? actividadGrupoId,
  }) async {
    try {
      final headers = await _headers();
      final body = {
        'nombre': nombre,
        'descripcion': descripcion ?? '',
        'capacidadMaxima': capacidadMaxima ?? 5,
        if (actividadGrupoId != null) 'actividadGrupoId': actividadGrupoId,
      };

      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/grupos'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 201 || res.statusCode == 200) {
        final data = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        return GrupoModel.fromJson(data);
      }
    } catch (e) {
      debugPrint('[ApiService] Error al crear grupo en area $convocatoriaId: $e');
    }
    return null;
  }

  // Docente/Admin: Remover estudiante de un grupo
  static Future<bool> removerMiembroGrupo(int convocatoriaId, int grupoId, int participanteId) async {
    try {
      final headers = await _headers();
      final res = await http.delete(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/grupos/$grupoId/miembros/$participanteId'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al remover estudiante $participanteId del grupo $grupoId: $e');
      return false;
    }
  }

  // ==========================================
  // ADMINISTRACIÓN DE CONVOCATORIAS (ADMIN ONLY)
  // ==========================================

  // Obtener catálogo de docentes y jurados para asignar como encargados
  static Future<Map<String, List<Map<String, dynamic>>>> getEncargadosDisponibles() async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/convocatorias/encargados-disponibles'),
        headers: headers,
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 200) {
        final data = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        final docs = (data['docentes'] as List<dynamic>? ?? [])
            .map((e) => e as Map<String, dynamic>)
            .toList();
        final jurs = (data['jurados'] as List<dynamic>? ?? [])
            .map((e) => e as Map<String, dynamic>)
            .toList();
        return {'docentes': docs, 'jurados': jurs};
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener encargados disponibles: $e');
    }
    return {'docentes': [], 'jurados': []};
  }

  // Admin: Publicar convocatoria en el portal
  static Future<bool> publicarConvocatoria(int convocatoriaId) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/publicar'),
        headers: headers,
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al publicar convocatoria $convocatoriaId: $e');
      return false;
    }
  }

  // Admin: Cambiar estado de convocatoria (BORRADOR, PUBLICADA, FINALIZADA)
  static Future<bool> cambiarEstadoConvocatoria(int convocatoriaId, String nuevoEstado) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/convocatorias/$convocatoriaId/estado?nuevoEstado=${Uri.encodeQueryComponent(nuevoEstado)}'),
        headers: headers,
      ).timeout(const Duration(seconds: 8));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al cambiar estado convocatoria $convocatoriaId: $e');
      return false;
    }
  }

  // Admin: Crear nueva convocatoria
  static Future<Map<String, dynamic>?> crearConvocatoria(Map<String, dynamic> data) async {
    try {
      final headers = await _headers();
      final res = await http.post(
        Uri.parse('$baseUrl/convocatorias'),
        headers: headers,
        body: jsonEncode(data),
      ).timeout(const Duration(seconds: 8));

      if (res.statusCode == 201 || res.statusCode == 200) {
        return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      }
    } catch (e) {
      debugPrint('[ApiService] Error al crear convocatoria: $e');
    }
    return null;
  }

  // Admin: Actualizar convocatoria existente
  static Future<bool> actualizarConvocatoria(int id, Map<String, dynamic> data) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/convocatorias/$id'),
        headers: headers,
        body: jsonEncode(data),
      ).timeout(const Duration(seconds: 8));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al actualizar convocatoria $id: $e');
      return false;
    }
  }

  // Obtener Perfil Público / Ficha Académica de un Usuario (para visualizar otros participantes)
  static Future<Map<String, dynamic>?> getPerfilPublico(int usuarioId) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/auth/usuarios/$usuarioId/perfil-publico'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener perfil público del usuario $usuarioId: $e');
    }
    return null;
  }

  // Subir imagen al backend (Multipart /api/uploads/imagen)
  static Future<Map<String, dynamic>?> subirImagen(Uint8List bytes, String filename) async {
    try {
      final token = await StorageService.getToken();
      final uri = Uri.parse('$baseUrl/uploads/imagen');
      final request = http.MultipartRequest('POST', uri);
      if (token != null) {
        request.headers['Authorization'] = 'Bearer $token';
      }
      request.files.add(
        http.MultipartFile.fromBytes('file', bytes, filename: filename),
      );
      final streamedResponse = await request.send().timeout(const Duration(seconds: 15));
      final response = await http.Response.fromStream(streamedResponse);
      if (response.statusCode == 200 || response.statusCode == 201) {
        return jsonDecode(utf8.decode(response.bodyBytes)) as Map<String, dynamic>;
      } else {
        debugPrint('[ApiService] Error subirImagen status: ${response.statusCode} - ${response.body}');
      }
    } catch (e) {
      debugPrint('[ApiService] Error al subir imagen: $e');
    }
    return null;
  }

  // Subir documento al backend (Multipart /api/uploads/documento)
  static Future<Map<String, dynamic>?> subirDocumento(Uint8List bytes, String filename) async {
    try {
      final token = await StorageService.getToken();
      final uri = Uri.parse('$baseUrl/uploads/documento');
      final request = http.MultipartRequest('POST', uri);
      if (token != null) {
        request.headers['Authorization'] = 'Bearer $token';
      }
      request.files.add(
        http.MultipartFile.fromBytes('file', bytes, filename: filename),
      );
      final streamedResponse = await request.send().timeout(const Duration(seconds: 25));
      final response = await http.Response.fromStream(streamedResponse);
      if (response.statusCode == 200 || response.statusCode == 201) {
        return jsonDecode(utf8.decode(response.bodyBytes)) as Map<String, dynamic>;
      } else {
        debugPrint('[ApiService] Error subirDocumento status: ${response.statusCode} - ${response.body}');
      }
    } catch (e) {
      debugPrint('[ApiService] Error al subir documento: $e');
    }
    return null;
  }

  // ==========================================
  // DOCUMENTOS & INVESTIGACIÓN (/api/documentos)
  // ==========================================

  static Future<List<Map<String, dynamic>>> getDocumentos() async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/documentos'),
        headers: headers,
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((e) => e as Map<String, dynamic>).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al listar documentos: $e');
    }
    return [];
  }

  static Future<Map<String, dynamic>?> getDocumento(int id) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/documentos/$id'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener documento $id: $e');
    }
    return null;
  }

  static Future<Map<String, dynamic>?> crearDocumento(Map<String, dynamic> data) async {
    try {
      final headers = await _headers();
      final res = await http.post(
        Uri.parse('$baseUrl/documentos'),
        headers: headers,
        body: jsonEncode(data),
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 200 || res.statusCode == 201) {
        return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      }
    } catch (e) {
      debugPrint('[ApiService] Error al crear documento: $e');
    }
    return null;
  }

  static Future<Map<String, dynamic>?> actualizarDocumento(int id, Map<String, dynamic> data) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/documentos/$id'),
        headers: headers,
        body: jsonEncode(data),
      ).timeout(const Duration(seconds: 6));

      if (res.statusCode == 200) {
        return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      }
    } catch (e) {
      debugPrint('[ApiService] Error al actualizar documento $id: $e');
    }
    return null;
  }

  static Future<bool> eliminarDocumento(int id) async {
    try {
      final headers = await _headers();
      final res = await http.delete(
        Uri.parse('$baseUrl/documentos/$id'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al eliminar documento $id: $e');
      return false;
    }
  }

  // ==========================================
  // GESTIÓN DE USUARIOS (ADMIN) (/api/admin/users)
  // ==========================================

  static Future<List<Map<String, dynamic>>> getAdminUsers({String? query}) async {
    try {
      final headers = await _headers();
      String url = '$baseUrl/admin/users';
      if (query != null && query.trim().isNotEmpty) {
        url += '?query=${Uri.encodeComponent(query.trim())}';
      }
      final res = await http.get(
        Uri.parse(url),
        headers: headers,
      ).timeout(const Duration(seconds: 7));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((e) => e as Map<String, dynamic>).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al listar usuarios admin: $e');
    }
    return [];
  }

  static Future<bool> updateUserRole(int id, String newRole) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/admin/users/$id/role'),
        headers: headers,
        body: jsonEncode({'rol': newRole}),
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al actualizar rol usuario $id: $e');
      return false;
    }
  }

  static Future<bool> updateUserStatus(int id, String newStatus) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/admin/users/$id/status'),
        headers: headers,
        body: jsonEncode({'estado': newStatus}),
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al actualizar estado usuario $id: $e');
      return false;
    }
  }

  // ==========================================
  // MATRIZ DE PERMISOS (/api/permisos)
  // ==========================================

  static Future<List<Map<String, dynamic>>> getPermisos() async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/permisos'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((e) => e as Map<String, dynamic>).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al obtener matriz de permisos: $e');
    }
    return [];
  }

  static Future<bool> updatePermiso(String rol, String modulo, bool puedeVer, bool puedeEditar) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/permisos'),
        headers: headers,
        body: jsonEncode({
          'rol': rol,
          'modulo': modulo,
          'puedeVer': puedeVer,
          'puedeEditar': puedeEditar,
        }),
      ).timeout(const Duration(seconds: 6));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al actualizar permiso $rol / $modulo: $e');
      return false;
    }
  }

  // ==========================================
  // NOTIFICACIONES IN-APP (/api/notificaciones)
  // ==========================================

  // Listar notificaciones del usuario
  static Future<List<Map<String, dynamic>>> listarNotificaciones({int limite = 30}) async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/notificaciones?limite=$limite'),
        headers: headers,
      ).timeout(const Duration(seconds: 5));

      if (res.statusCode == 200) {
        final list = jsonDecode(utf8.decode(res.bodyBytes)) as List<dynamic>;
        return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }
    } catch (e) {
      debugPrint('[ApiService] Error al listar notificaciones: $e');
    }
    return [];
  }

  // Contar cantidad de notificaciones no leídas (para campanita / badge)
  static Future<int> contarNotificacionesNoLeidas() async {
    try {
      final headers = await _headers();
      final res = await http.get(
        Uri.parse('$baseUrl/notificaciones/no-leidas'),
        headers: headers,
      ).timeout(const Duration(seconds: 4));

      if (res.statusCode == 200) {
        final data = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        return (data['count'] as num?)?.toInt() ?? 0;
      }
    } catch (e) {
      debugPrint('[ApiService] Error al contar notificaciones no leídas: $e');
    }
    return 0;
  }

  // Marcar una notificación como leída
  static Future<bool> marcarNotificacionLeida(int id) async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/notificaciones/$id/leer'),
        headers: headers,
      ).timeout(const Duration(seconds: 4));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al marcar leída notificación $id: $e');
      return false;
    }
  }

  // Marcar todas las notificaciones como leídas
  static Future<bool> marcarTodasNotificacionesLeidas() async {
    try {
      final headers = await _headers();
      final res = await http.put(
        Uri.parse('$baseUrl/notificaciones/leer-todas'),
        headers: headers,
      ).timeout(const Duration(seconds: 4));

      return res.statusCode == 200;
    } catch (e) {
      debugPrint('[ApiService] Error al marcar todas las notificaciones como leídas: $e');
      return false;
    }
  }

  // Registrar o actualizar token FCM para notificaciones Push
  static Future<bool> actualizarFcmToken(String fcmToken) async {
    try {
      final headers = await _headers();
      if (!headers.containsKey('Authorization')) {
        debugPrint('[ApiService] actualizarFcmToken omitido: usuario no autenticado aún.');
        return false;
      }
      final res = await http.put(
        Uri.parse('$baseUrl/auth/fcm-token'),
        headers: headers,
        body: jsonEncode({'fcmToken': fcmToken}),
      ).timeout(const Duration(seconds: 5));

      final ok = res.statusCode == 200;
      if (ok) {
        debugPrint('[ApiService] FCM Token guardado exitosamente en el backend.');
      } else {
        debugPrint('[ApiService] Error al sincronizar FCM token: HTTP ${res.statusCode} - ${res.body}');
      }
      return ok;
    } catch (e) {
      debugPrint('[ApiService] Error al sincronizar FCM token: $e');
      return false;
    }
  }

  // ==========================================
  // INTELIGENCIA ARTIFICIAL & REPORTES GENERATIVOS
  // ==========================================

  /// Consulta el motor de reportes generativos con IA (Groq LPU)
  static Future<Map<String, dynamic>> consultarReporteIA({
    required String prompt,
    String? tablaFiltro,
  }) async {
    try {
      final headers = await _headers();
      final body = {
        'prompt': prompt.trim(),
        if (tablaFiltro != null && tablaFiltro.isNotEmpty) 'tablaFiltro': tablaFiltro,
      };

      final res = await http.post(
        Uri.parse('$baseUrl/reportes-ia/consultar'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 40));

      if (res.statusCode == 200) {
        return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      } else {
        String errMsg = 'Error ${res.statusCode} al generar reporte';
        try {
          final errBody = jsonDecode(utf8.decode(res.bodyBytes));
          if (errBody is Map && errBody['error'] != null) {
            errMsg = errBody['error'].toString();
          }
        } catch (_) {}
        return {
          'exito': false,
          'error': errMsg,
          'titulo': 'Error',
          'explicacion': errMsg,
          'columnas': <String>[],
          'filas': <Map<String, dynamic>>[],
          'kpis': <Map<String, dynamic>>[],
          'tiempoEjecucionMs': 0,
        };
      }
    } catch (e) {
      debugPrint('[ApiService] Error en consultarReporteIA: $e');
      return {
        'exito': false,
        'error': 'No se pudo conectar con el motor de IA: $e',
        'titulo': 'Error de Conexión',
        'explicacion': e.toString(),
        'columnas': <String>[],
        'filas': <Map<String, dynamic>>[],
        'kpis': <Map<String, dynamic>>[],
        'tiempoEjecucionMs': 0,
      };
    }
  }

  /// Conversa con el Agente IA de Convocatorias para auto-completar el formulario
  static Future<Map<String, dynamic>> chatAgenteConvocatoria({
    required String mensaje,
    Map<String, dynamic>? estadoActual,
    List<Map<String, String>>? historial,
  }) async {
    try {
      final headers = await _headers();
      final body = {
        'mensaje': mensaje.trim(),
        'estadoActual': estadoActual ?? {},
        'historial': historial ?? [],
      };

      final res = await http.post(
        Uri.parse('$baseUrl/agente/convocatorias/chat'),
        headers: headers,
        body: jsonEncode(body),
      ).timeout(const Duration(seconds: 45));

      if (res.statusCode == 200) {
        return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      } else {
        String errMsg = 'Error ${res.statusCode} en el Agente IA';
        try {
          final errBody = jsonDecode(utf8.decode(res.bodyBytes));
          if (errBody is Map && errBody['message'] != null) {
            errMsg = errBody['message'].toString();
          }
        } catch (_) {}
        return {
          'mensajeAgente': 'Ocurrió un error al procesar tu solicitud: $errMsg',
          'borradorActualizado': estadoActual ?? {},
          'camposFaltantes': <String>[],
          'docentesDisponibles': <dynamic>[],
          'porcentajeProgreso': 0,
        };
      }
    } catch (e) {
      debugPrint('[ApiService] Error en chatAgenteConvocatoria: $e');
      return {
        'mensajeAgente': 'No se pudo conectar con el servicio de IA: $e',
        'borradorActualizado': estadoActual ?? {},
        'camposFaltantes': <String>[],
        'docentesDisponibles': <dynamic>[],
        'porcentajeProgreso': 0,
      };
    }
  }

  /// Conversa con el Copiloto IA global (navegacion, tareas, lotes, reportes PDF)
  static Future<Map<String, dynamic>> chatCopiloto({
    required String mensaje,
    List<Map<String, String>>? historial,
    String? rutaActual,
    Map<String, dynamic>? draftConvocatoria,
    Map<String, dynamic>? contextoActivo,
    bool tienePortadaAdjunta = false,
    String? nombrePortadaAdjunta,
  }) async {
    try {
      final headers = await _headers();
      final payload = jsonEncode({
        'mensaje': mensaje.trim(),
        'historial': historial ?? [],
        'rutaActual': rutaActual ?? '/dashboard',
        if (draftConvocatoria != null && draftConvocatoria.isNotEmpty)
          'draftConvocatoria': draftConvocatoria,
        if (contextoActivo != null && contextoActivo.isNotEmpty)
          'contextoActivo': contextoActivo,
        if (tienePortadaAdjunta) 'tienePortadaAdjunta': true,
        if (nombrePortadaAdjunta != null && nombrePortadaAdjunta.isNotEmpty)
          'nombrePortadaAdjunta': nombrePortadaAdjunta,
      });

      for (int intento = 0; intento < 2; intento++) {
        final res = await http
            .post(
              Uri.parse('$baseUrl/copiloto/chat'),
              headers: headers,
              body: payload,
            )
            .timeout(const Duration(seconds: 60));

        if (res.statusCode == 200) {
          final decoded = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
          final msg = (decoded['mensaje'] ?? '').toString().toLowerCase();
          final esTransitorio = decoded['accion'] == 'NONE' &&
              (msg.contains('inconveniente') || msg.contains('problema temporal'));
          if (esTransitorio && intento == 0) {
            await Future.delayed(const Duration(milliseconds: 700));
            continue;
          }
          return decoded;
        }
        if (intento == 0 && res.statusCode >= 500) {
          await Future.delayed(const Duration(milliseconds: 700));
          continue;
        }
        return {
          'mensaje': 'No pude procesar tu solicitud (HTTP ${res.statusCode}). Intenta de nuevo.',
          'accion': 'NONE',
        };
      }
      return {
        'mensaje': 'Ocurrió un inconveniente temporal al procesar tu solicitud. Inténtalo de nuevo.',
        'accion': 'NONE',
      };
    } catch (e) {
      debugPrint('[ApiService] Error en chatCopiloto: $e');
      return {
        'mensaje': 'Error de conexión con el Copiloto: $e',
        'accion': 'NONE',
      };
    }
  }

  /// Transcribe un archivo de audio usando Groq Whisper en el backend
  static Future<String?> transcribirAudioCopiloto(String filePath) async {
    try {
      final token = await StorageService.getToken();
      final req = http.MultipartRequest(
        'POST',
        Uri.parse('$baseUrl/copiloto/transcribir'),
      );
      if (token != null) {
        req.headers['Authorization'] = 'Bearer $token';
      }
      req.files.add(await http.MultipartFile.fromPath('audio', filePath));

      final streamed = await req.send().timeout(const Duration(seconds: 35));
      final res = await http.Response.fromStream(streamed);
      if (res.statusCode == 200) {
        final body = jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
        return body['texto']?.toString().trim();
      }
      String errMsg = res.statusCode == 404
          ? 'El servidor ($baseUrl) aún no tiene activo /api/copiloto/transcribir. Reinicia o actualiza el backend.'
          : 'Error ${res.statusCode}';
      if (res.statusCode != 404) {
        try {
          final parsed = jsonDecode(utf8.decode(res.bodyBytes));
          if (parsed is Map && parsed['error'] != null) {
            errMsg = parsed['error'].toString();
          }
        } catch (_) {}
      }
      throw Exception(errMsg);
    } catch (e) {
      debugPrint('[ApiService] Error en transcribirAudioCopiloto: $e');
      rethrow;
    }
  }

  /// Confirma una accion pendiente Human-in-the-Loop del Copiloto
  static Future<Map<String, dynamic>> confirmarCopiloto(Map<String, dynamic> payload) async {
    try {
      final headers = await _headers();
      final res = await http
          .post(
            Uri.parse('$baseUrl/copiloto/confirmar'),
            headers: headers,
            body: jsonEncode(payload),
          )
          .timeout(const Duration(seconds: 30));

      if (res.statusCode == 200) {
        return jsonDecode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>;
      }
      String errMsg = 'Error ${res.statusCode}';
      try {
        final parsed = jsonDecode(utf8.decode(res.bodyBytes));
        if (parsed is Map && parsed['message'] != null) {
          errMsg = parsed['message'].toString();
        }
      } catch (_) {}
      return {'mensaje': 'No se pudo confirmar la acción: $errMsg'};
    } catch (e) {
      debugPrint('[ApiService] Error en confirmarCopiloto: $e');
      return {'mensaje': 'Error de conexión al confirmar: $e'};
    }
  }
}
