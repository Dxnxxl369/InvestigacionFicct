import 'package:flutter/material.dart';
import '../models/convocatoria_model.dart';
import '../models/tarea_model.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../widgets/liquid_navbar.dart';
import '../widgets/copiloto_bubble_overlay.dart';
import 'dashboard/dashboard_screen.dart';
import 'reportes/reportes_ia_screen.dart';
import 'usuarios/usuarios_screen.dart';
import 'moodle/mis_areas_screen.dart';
import 'moodle/aula_virtual_screen.dart';
import 'moodle/tarea_entrega_screen.dart';
import 'moodle/speedgrader_screen.dart';
import 'moodle/mis_pendientes_screen.dart';
import 'convocatorias/convocatorias_screen.dart';
import 'convocatorias/convocatoria_detalle_screen.dart';
import 'convocatorias/crear_convocatoria_screen.dart';
import 'perfil/perfil_screen.dart';
import 'documentos/biblioteca_screen.dart';
import 'jurado/jurado_evaluacion_screen.dart';
import '../config/app_theme.dart';
import '../services/fcm_service.dart';

class MainScaffold extends StatefulWidget {
  final AuthService authService;
  final VoidCallback onLogout;
  final VoidCallback onToggleTheme;

  const MainScaffold({
    super.key,
    required this.authService,
    required this.onLogout,
    required this.onToggleTheme,
  });

  @override
  State<MainScaffold> createState() => _MainScaffoldState();
}

class _MainScaffoldState extends State<MainScaffold> {
  int _currentTab = 0;

  @override
  void initState() {
    super.initState();
    FcmService.syncTokenWithBackend();
    FcmService.onNotificationTapped = _handleNotificationTapped;
  }

  void _handleNotificationTapped(Map<String, dynamic> data) {
    if (!mounted) return;
    final tareaIdStr = data['tareaId']?.toString();
    final convocatoriaIdStr = data['convocatoriaId']?.toString();
    final tipo = data['tipo']?.toString();

    if (tareaIdStr != null && tareaIdStr.isNotEmpty) {
      final tid = int.tryParse(tareaIdStr);
      if (tid != null) {
        if (widget.authService.isDocente || tipo == 'NUEVA_ENTREGA') {
          _abrirSpeedGrader(tareaId: tid);
        } else {
          _abrirMisPendientes();
        }
        return;
      }
    }

    if (convocatoriaIdStr != null && convocatoriaIdStr.isNotEmpty) {
      final cid = int.tryParse(convocatoriaIdStr);
      if (cid != null) {
        // Redirigir a la pestaña de Cursos o Convocatorias
        if (tipo == 'SOLICITUD_ADMITIDA' || tipo == 'INSCRIPCION_ACEPTADA') {
          _onTabTapped(1); // Cursos
        } else {
          _onTabTapped(2); // Convocatorias
        }
        return;
      }
    }

    // Fallback general al recibir aviso
    if (tipo == 'CONVOCATORIA_PUBLICADA' || tipo == 'NUEVA_CONVOCATORIA') {
      _onTabTapped(2);
    } else {
      _onTabTapped(1);
    }
  }

  void _onTabTapped(int index) {
    setState(() {
      _currentTab = index;
    });
  }

  // Navegación nativa con Navigator.push para preservar el historial completo y botón atrás de Android
  void _abrirAula(ConvocatoriaModel curso) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => AulaVirtualScreen(
          curso: curso,
          onBack: () => Navigator.of(ctx).pop(),
          onOpenTarea: _abrirTarea,
          onOpenSpeedGrader: (int tareaId) => _abrirSpeedGrader(tareaId: tareaId),
        ),
      ),
    );
  }

  void _abrirTarea(TareaModel tarea) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => TareaEntregaScreen(
          tarea: tarea,
          onBack: () => Navigator.of(ctx).pop(),
        ),
      ),
    );
  }

  void _abrirMisPendientes() {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => MisPendientesScreen(
          onBack: () => Navigator.of(ctx).pop(),
        ),
      ),
    );
  }

  void _abrirBiblioteca() {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const BibliotecaScreen()));
  }

  void _abrirEvaluacionJurado() {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => JuradoEvaluacionScreen(
          onBack: () => Navigator.of(ctx).pop(),
        ),
      ),
    );
  }

  void _abrirSpeedGrader({int? tareaId}) {
    if (tareaId == null) {
      _onTabTapped(1); // Redirigir a Mis Áreas para elegir materia y tarea real
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Text('Ingresa a un área para calificar una tarea específica.'),
          backgroundColor: AppTheme.seal,
        ),
      );
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => SpeedGraderScreen(
          tareaId: tareaId,
          onBack: () => Navigator.of(ctx).pop(),
        ),
      ),
    );
  }

  void _abrirConvocatoriaDetalle(ConvocatoriaModel conv) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => ConvocatoriaDetalleScreen(
          convocatoria: conv,
          onBack: () => Navigator.of(ctx).pop(),
          onOpenAula: _abrirAula,
        ),
      ),
    );
  }

  void _abrirCrearConvocatoria() async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => CrearConvocatoriaScreen(
          onBack: () => Navigator.of(ctx).pop(),
        ),
      ),
    );
    if (mounted) setState(() {});
  }

  Future<void> _navegarDesdeCopiloto(String ruta) async {
    if (!mounted) return;
    final clean = ruta.trim();

    if (clean.startsWith('/dashboard/convocatorias/')) {
      final rest = clean.substring('/dashboard/convocatorias/'.length);
      final idStr = rest.split('?').first.split('/').first;
      final convId = int.tryParse(idStr);
      if (convId != null) {
        final conv = await ApiService.getConvocatoriaDetalle(convId);
        if (conv != null && mounted) {
          _abrirAula(conv);
          return;
        }
      }
      _onTabTapped(1);
      return;
    }

    if (clean.startsWith('/dashboard/reportes')) {
      final parsedUri = Uri.tryParse(clean);
      final prePrompt = parsedUri?.queryParameters['q'] ??
          parsedUri?.queryParameters['prompt'];
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (ctx) => ReportesIAScreen(
            initialPrompt: prePrompt,
            onBack: () => Navigator.of(ctx).pop(),
          ),
        ),
      );
      return;
    }
    if (clean.startsWith('/dashboard/usuarios')) {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (ctx) => UsuariosScreen(onBack: () => Navigator.of(ctx).pop()),
        ),
      );
      return;
    }
    if (clean.startsWith('/dashboard/biblioteca') || clean == '/biblioteca') {
      _abrirBiblioteca();
      return;
    }
    if (clean.startsWith('/dashboard/jurado')) {
      _abrirEvaluacionJurado();
      return;
    }
    if (clean.startsWith('/dashboard/mis-pendientes')) {
      _abrirMisPendientes();
      return;
    }
    if (clean.startsWith('/dashboard/mis-areas')) {
      _onTabTapped(1);
      return;
    }
    if (clean.startsWith('/dashboard/convocatorias')) {
      _onTabTapped(2);
      return;
    }
    if (clean.startsWith('/dashboard/perfil')) {
      _onTabTapped(3);
      return;
    }
    _onTabTapped(0);
  }

  String _rutaActualCopiloto() {
    switch (_currentTab) {
      case 1:
        return '/dashboard/mis-areas';
      case 2:
        return '/dashboard/convocatorias';
      case 3:
        return '/dashboard/perfil';
      default:
        return '/dashboard';
    }
  }

  @override
  Widget build(BuildContext context) {
    Widget currentBody;
    switch (_currentTab) {
      case 0:
        currentBody = DashboardScreen(
          authService: widget.authService,
          onNavigateTab: _onTabTapped,
          onOpenSpeedGrader: () => _abrirSpeedGrader(),
          onOpenAula: _abrirAula,
          onOpenMisPendientes: _abrirMisPendientes,
          onOpenBiblioteca: _abrirBiblioteca,
          onOpenJurado: _abrirEvaluacionJurado,
          onToggleTheme: widget.onToggleTheme,
        );
        break;
      case 1:
        currentBody = MisAreasScreen(
          onOpenAula: _abrirAula,
        );
        break;
      case 2:
        currentBody = ConvocatoriasScreen(
          onOpenDetalle: _abrirConvocatoriaDetalle,
          onNuevaConvocatoria: _abrirCrearConvocatoria,
        );
        break;
      case 3:
        currentBody = PerfilScreen(
          authService: widget.authService,
          onLogout: widget.onLogout,
          onToggleTheme: widget.onToggleTheme,
        );
        break;
      default:
        currentBody = const SizedBox.shrink();
    }

    // PopScope asegura que si el usuario está en otra pestaña y presiona atrás, regrese al Inicio antes de salir
    return PopScope(
      canPop: _currentTab == 0,
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop && _currentTab != 0) {
          setState(() => _currentTab = 0);
        }
      },
      child: Scaffold(
        body: Stack(
          children: [
            currentBody,
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: LiquidNavbar(
                currentIndex: _currentTab,
                onTap: _onTabTapped,
              ),
            ),
            CopilotoBubbleOverlay(
              userRole: widget.authService.currentUser?.rol ?? 'ESTUDIANTE',
              userName: widget.authService.currentUser?.nombre ?? 'Usuario',
              userId: widget.authService.currentUser?.id,
              rutaActual: _rutaActualCopiloto(),
              onNavigateRoute: _navegarDesdeCopiloto,
            ),
          ],
        ),
      ),
    );
  }
}
