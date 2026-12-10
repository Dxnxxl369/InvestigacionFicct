import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:file_picker/file_picker.dart';
import '../../config/app_theme.dart';
import '../../models/convocatoria_model.dart';
import '../../services/api_service.dart';
import 'agente_convocatoria_screen.dart';

class CrearConvocatoriaScreen extends StatefulWidget {
  final VoidCallback onBack;
  final ConvocatoriaModel? convocatoriaParaEditar;
  final VoidCallback? onSaved;
  final Map<String, dynamic>? initialDraft;

  const CrearConvocatoriaScreen({
    super.key,
    required this.onBack,
    this.convocatoriaParaEditar,
    this.onSaved,
    this.initialDraft,
  });

  @override
  State<CrearConvocatoriaScreen> createState() => _CrearConvocatoriaScreenState();
}

class _CrearConvocatoriaScreenState extends State<CrearConvocatoriaScreen> {
  final _formKey = GlobalKey<FormState>();
  final _tituloCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _urlImagenCtrl = TextEditingController();

  // Entrada numérica natural estricta (Only INT)
  final _cuposMinCtrl = TextEditingController(text: '2');
  final _cuposMaxCtrl = TextEditingController(text: '4');

  final _nuevaRestriccionCtrl = TextEditingController();
  List<String> _restricciones = [
    'Estudiante regular activo de la Facultad FICCT',
    'Promedio ponderado acumulado ≥ 70',
    'Carta de aval del docente guía del proyecto',
  ];

  String _tipo = 'FERIA';
  String _modalidadInscripcion = 'GRUPAL';
  DateTime _fechaCierre = DateTime.now().add(const Duration(days: 30));
  bool _publicarInmediatamente = true;
  String _estadoEdicion = 'BORRADOR';
  bool _isSubmitting = false;
  bool _isUploadingImage = false;
  String? _imagenSeleccionada;
  String? _archivoInformacionUrl;
  String? _archivoInformacionNombre;
  PlatformFile? _archivoInformacionPendiente;
  int _modoImagen = 0; // 0: Prediseñadas, 1: URL Personalizada, 2: Subir Archivo
  int _currentStep = 1; // 1..4
  bool _viewModeSteps = true; // true: 4 Pasos, false: Directo (Todo en uno)

  // Catálogo de docentes de la base de datos
  List<Map<String, dynamic>> _docentesDisponibles = [];
  final Set<int> _selectedDocenteIds = {};
  bool _cargandoEncargados = true;

  bool get isEditing => widget.convocatoriaParaEditar != null;

  final List<Map<String, String>> _imagenesPredeterminadas = [
    {
      'label': 'Feria de Ciencias & Robótica',
      'url': 'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=800&q=80',
    },
    {
      'label': 'Hackathon Tecnológico',
      'url': 'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?auto=format&fit=crop&w=800&q=80',
    },
    {
      'label': 'Concurso de Programación',
      'url': 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=800&q=80',
    },
    {
      'label': 'Investigación & Grado',
      'url': 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=800&q=80',
    },
  ];

  @override
  void initState() {
    super.initState();
    if (isEditing) {
      final c = widget.convocatoriaParaEditar!;
      _tituloCtrl.text = c.titulo;
      _descCtrl.text = c.descripcion;
      _tipo = c.tipo;
      _modalidadInscripcion = c.modalidadInscripcion;
      _publicarInmediatamente = c.estado == 'PUBLICADA';
      _estadoEdicion = c.estado;
      _imagenSeleccionada = c.imagenPortada ?? _imagenesPredeterminadas[0]['url'];
      _archivoInformacionUrl = c.archivoInformacionUrl;
      _archivoInformacionNombre = c.archivoInformacionNombre;
      _urlImagenCtrl.text = c.imagenPortada ?? '';
      _restricciones = List.from(c.requisitos);

      if (c.fechaCierre != null) {
        try {
          _fechaCierre = DateTime.parse(c.fechaCierre!);
        } catch (_) {}
      }

      if (c.tamanoEquipo != null) {
        final matches = RegExp(r'\d+').allMatches(c.tamanoEquipo!).map((m) => m.group(0)!).toList();
        if (matches.length >= 2) {
          _cuposMinCtrl.text = matches[0];
          _cuposMaxCtrl.text = matches[1];
        } else if (matches.length == 1) {
          _cuposMinCtrl.text = '1';
          _cuposMaxCtrl.text = matches[0];
        }
      }

      _selectedDocenteIds.addAll(c.docenteIds);
    } else if (widget.initialDraft != null) {
      final d = widget.initialDraft!;
      if (d['titulo'] != null) _tituloCtrl.text = d['titulo'].toString();
      if (d['descripcion'] != null) _descCtrl.text = d['descripcion'].toString();
      if (d['tipo'] != null) _tipo = d['tipo'].toString();
      if (d['modalidadInscripcion'] != null) _modalidadInscripcion = d['modalidadInscripcion'].toString();
      if (d['cuposMinEquipo'] != null) _cuposMinCtrl.text = d['cuposMinEquipo'].toString();
      if (d['cuposMaxEquipo'] != null) _cuposMaxCtrl.text = d['cuposMaxEquipo'].toString();
      if (d['fechaFinInscripcion'] != null) {
        try {
          _fechaCierre = DateTime.parse(d['fechaFinInscripcion'].toString());
        } catch (_) {}
      }
      if (d['requisitos'] is List) {
        _restricciones = (d['requisitos'] as List).map((e) => e.toString()).toList();
      }
      if (d['selectedDocenteIds'] is List) {
        _selectedDocenteIds.clear();
        for (final id in d['selectedDocenteIds']) {
          final nid = (id as num?)?.toInt();
          if (nid != null) _selectedDocenteIds.add(nid);
        }
      }
      _imagenSeleccionada = _imagenesPredeterminadas[0]['url'];
    } else {
      _imagenSeleccionada = _imagenesPredeterminadas[0]['url'];
    }
    _cargarEncargados();
  }

  @override
  void dispose() {
    _tituloCtrl.dispose();
    _descCtrl.dispose();
    _urlImagenCtrl.dispose();
    _cuposMinCtrl.dispose();
    _cuposMaxCtrl.dispose();
    _nuevaRestriccionCtrl.dispose();
    super.dispose();
  }

  Future<void> _cargarEncargados() async {
    setState(() => _cargandoEncargados = true);
    final data = await ApiService.getEncargadosDisponibles();
    if (mounted) {
      setState(() {
        _docentesDisponibles = data['docentes'] ?? [];
      });

      // Si estamos editando y los IDs no venían en el objeto, consultar los participantes asignados
      if (isEditing && _selectedDocenteIds.isEmpty) {
        final partes = await ApiService.getParticipantes(widget.convocatoriaParaEditar!.id);
        if (mounted) {
          setState(() {
            for (final p in partes) {
              final uid = (p['usuarioId'] ?? p['id'] as num?)?.toInt();
              if (uid != null) {
                if (p['rol'] == 'DOCENTE') _selectedDocenteIds.add(uid);
              }
            }
          });
        }
      } else if (!isEditing && _selectedDocenteIds.isEmpty && _docentesDisponibles.isNotEmpty) {
        // Seleccionar primer docente por defecto en nueva creación
        final firstId = (_docentesDisponibles.first['id'] as num?)?.toInt();
        if (firstId != null) _selectedDocenteIds.add(firstId);
      }

      if (mounted) {
        setState(() => _cargandoEncargados = false);
      }
    }
  }

  void _agregarRestriccion() {
    final text = _nuevaRestriccionCtrl.text.trim();
    if (text.isNotEmpty && !_restricciones.contains(text)) {
      setState(() {
        _restricciones.add(text);
        _nuevaRestriccionCtrl.clear();
      });
    }
  }

  void _eliminarRestriccion(int index) {
    setState(() {
      _restricciones.removeAt(index);
    });
  }

  Future<void> _selectFechaCierre() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _fechaCierre,
      firstDate: DateTime.now().subtract(const Duration(days: 365)),
      lastDate: DateTime.now().add(const Duration(days: 730)),
      helpText: 'SELECCIONAR FECHA LÍMITE',
      confirmText: 'CONFIRMAR',
      cancelText: 'CANCELAR',
    );
    if (picked != null) {
      setState(() => _fechaCierre = picked);
    }
  }

  // Selector Modal con Buscador en Vivo para Múltiples Docentes
  Future<void> _showBuscarDocentesModal() async {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    String searchQuery = '';

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final filtrados = _docentesDisponibles.where((doc) {
            final nombre = '${doc['nombre'] ?? ""} ${doc['apellido'] ?? ""}'.toLowerCase();
            final email = (doc['email'] ?? '').toString().toLowerCase();
            final q = searchQuery.toLowerCase().trim();
            return nombre.contains(q) || email.contains(q);
          }).toList();

          return Container(
            height: MediaQuery.of(ctx).size.height * 0.75,
            decoration: BoxDecoration(
              color: isDark ? AppTheme.darkPaper : AppTheme.paper,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            ),
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: isDark ? AppTheme.darkLine : AppTheme.line,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    const Icon(Icons.school_rounded, color: AppTheme.accent),
                    const SizedBox(width: 8),
                    const Expanded(
                      child: Text(
                        'Asignar Docentes Encargados',
                        style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                      ),
                    ),
                    Text(
                      '${_selectedDocenteIds.length} sel.',
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: AppTheme.accent),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                TextField(
                  decoration: InputDecoration(
                    hintText: 'Buscar docente por nombre o correo...',
                    prefixIcon: const Icon(Icons.search_rounded),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    filled: true,
                    fillColor: isDark ? AppTheme.darkPaperSunken : AppTheme.paperSunken,
                  ),
                  onChanged: (val) => setSheetState(() => searchQuery = val),
                ),
                const SizedBox(height: 12),
                Expanded(
                  child: filtrados.isEmpty
                      ? const Center(
                          child: Text(
                            'No se encontraron docentes con ese criterio.',
                            style: TextStyle(color: AppTheme.inkSoft, fontSize: 13),
                          ),
                        )
                      : ListView.separated(
                          itemCount: filtrados.length,
                          separatorBuilder: (_, __) => const Divider(height: 1),
                          itemBuilder: (context, idx) {
                            final doc = filtrados[idx];
                            final id = (doc['id'] as num?)?.toInt() ?? 0;
                            final nombre = '${doc['nombre'] ?? ""} ${doc['apellido'] ?? ""}'.trim();
                            final email = doc['email'] ?? '';
                            final isSel = _selectedDocenteIds.contains(id);

                            return CheckboxListTile(
                              value: isSel,
                              activeColor: AppTheme.accent,
                              contentPadding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              title: Text(
                                nombre.isNotEmpty ? nombre : email,
                                style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600),
                              ),
                              subtitle: Text(email, style: const TextStyle(fontSize: 11.5, color: AppTheme.inkSoft)),
                              secondary: CircleAvatar(
                                radius: 18,
                                backgroundColor: isSel ? AppTheme.accentSoft : (isDark ? AppTheme.darkPaperSunken : AppTheme.paperSunken),
                                child: Text(
                                  nombre.isNotEmpty ? nombre[0].toUpperCase() : 'D',
                                  style: TextStyle(
                                    fontWeight: FontWeight.bold,
                                    color: isSel ? AppTheme.accentDark : AppTheme.inkSoft,
                                  ),
                                ),
                              ),
                              onChanged: (val) {
                                setSheetState(() {
                                  if (val == true) {
                                    _selectedDocenteIds.add(id);
                                  } else {
                                    _selectedDocenteIds.remove(id);
                                  }
                                });
                                setState(() {});
                              },
                            );
                          },
                        ),
                ),
                const SizedBox(height: 12),
                ElevatedButton(
                  onPressed: () => Navigator.pop(ctx),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.accent,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 13),
                  ),
                  child: Text('Confirmar Selección (${_selectedDocenteIds.length})'),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  // Subir imagen real desde el dispositivo usando FilePicker
  Future<void> _seleccionarArchivoInformacion() async {
    final resultado = await FilePicker.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf', 'doc', 'docx'],
      withData: true,
    );
    if (resultado == null || resultado.files.isEmpty) return;
    final archivo = resultado.files.first;
    if (archivo.bytes == null) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No se pudo leer el archivo seleccionado.')));
      }
      return;
    }
    if (mounted) setState(() => _archivoInformacionPendiente = archivo);
  }

  Future<void> _pickAndUploadImage() async {
    try {
      final result = await FilePicker.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'],
        withData: true,
      );

      if (result != null && result.files.isNotEmpty) {
        final file = result.files.first;
        if (file.bytes == null) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('No se pudieron leer los datos del archivo seleccionado.')),
            );
          }
          return;
        }

        setState(() => _isUploadingImage = true);

        final uploadRes = await ApiService.subirImagen(file.bytes!, file.name);

        if (mounted) {
          setState(() => _isUploadingImage = false);

          if (uploadRes != null && (uploadRes['url'] != null || uploadRes['relativePath'] != null)) {
            final finalUrl = uploadRes['url'] ?? uploadRes['relativePath'];
            setState(() {
              _imagenSeleccionada = finalUrl;
              _urlImagenCtrl.text = finalUrl;
            });
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                backgroundColor: Color(0xFF10B981),
                content: Text('¡Imagen de portada subida exitosamente al servidor!'),
              ),
            );
          } else {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                backgroundColor: AppTheme.danger,
                content: Text('Error al subir la imagen al servidor. Verifica el formato.'),
              ),
            );
          }
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isUploadingImage = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(backgroundColor: AppTheme.danger, content: Text('Error al seleccionar archivo: $e')),
        );
      }
    }
  }

  Future<void> _handleSubmit() async {
    if (!_formKey.currentState!.validate()) return;

    final cuposMin = int.tryParse(_cuposMinCtrl.text.trim()) ?? 1;
    final cuposMax = int.tryParse(_cuposMaxCtrl.text.trim()) ?? 4;

    if (cuposMin < 1) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('El cupo mínimo debe ser un número entero mayor o igual a 1.')),
      );
      return;
    }
    if (cuposMax < cuposMin) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('La cantidad máxima de integrantes no puede ser menor al mínimo.')),
      );
      return;
    }
    if (_modalidadInscripcion == 'GRUPAL' && (cuposMin < 2 || cuposMax > 50)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('La inscripción grupal requiere entre 2 y 50 integrantes.')),
      );
      return;
    }

    setState(() => _isSubmitting = true);

    if (_archivoInformacionPendiente != null) {
      final archivo = _archivoInformacionPendiente!;
      final subida = await ApiService.subirDocumento(archivo.bytes!, archivo.name);
      if (subida == null) {
        if (mounted) {
          setState(() => _isSubmitting = false);
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('No se pudo subir el archivo informativo.')));
        }
        return;
      }
      _archivoInformacionUrl = (subida['relativePath'] ?? subida['url']) as String?;
      _archivoInformacionNombre = archivo.name;
    }

    final fechaStr = '${_fechaCierre.year}-${_fechaCierre.month.toString().padLeft(2, '0')}-${_fechaCierre.day.toString().padLeft(2, '0')}';

    final tamanoEquipoStr = cuposMin == cuposMax
        ? 'Hasta $cuposMax integrantes'
        : '$cuposMin a $cuposMax integrantes';

    // Determinar imagen final
    String finalImage = _imagenSeleccionada ?? _imagenesPredeterminadas[0]['url']!;
    if (_modoImagen == 1 && _urlImagenCtrl.text.trim().isNotEmpty) {
      finalImage = _urlImagenCtrl.text.trim();
    }

    final payload = {
      'titulo': _tituloCtrl.text.trim(),
      'descripcion': _descCtrl.text.trim(),
      'tipo': _tipo,
      'modalidadInscripcion': _modalidadInscripcion,
      'fechaCierre': fechaStr,
      'tamanoEquipo': _modalidadInscripcion == 'GRUPAL' ? tamanoEquipoStr : null,
      if (_modalidadInscripcion == 'GRUPAL') 'maxIntegrantesFeria': cuposMax,
      'imagenPortada': finalImage,
      'archivoInformacionUrl': _archivoInformacionUrl ?? '',
      'archivoInformacionNombre': _archivoInformacionNombre ?? '',
      'requisitos': _restricciones,
      'docenteIds': _selectedDocenteIds.toList(),
    };

    if (isEditing) {
      final id = widget.convocatoriaParaEditar!.id;
      final ok = await ApiService.actualizarConvocatoria(id, payload);

      if (mounted) {
        setState(() => _isSubmitting = false);

        if (ok) {
          if (_estadoEdicion != widget.convocatoriaParaEditar!.estado) {
            await ApiService.cambiarEstadoConvocatoria(id, _estadoEdicion);
          }

          if (!mounted) return;
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              backgroundColor: const Color(0xFF10B981),
              content: Text('¡Convocatoria "${_tituloCtrl.text}" actualizada exitosamente!'),
            ),
          );
          widget.onSaved?.call();
          widget.onBack();
        } else {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              backgroundColor: AppTheme.danger,
              content: Text('Error al actualizar convocatoria. Verifica permisos de Administrador.'),
            ),
          );
        }
      }
    } else {
      final creada = await ApiService.crearConvocatoria(payload);

      if (mounted) {
        if (creada != null) {
          final id = (creada['id'] as num?)?.toInt();

          if (_publicarInmediatamente && id != null) {
            await ApiService.publicarConvocatoria(id);
          }

          if (!mounted) return;
          setState(() => _isSubmitting = false);

          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              backgroundColor: const Color(0xFF10B981),
              content: Row(
                children: [
                  const Icon(Icons.check_circle_rounded, color: Colors.white, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      _publicarInmediatamente
                          ? '¡Convocatoria "${_tituloCtrl.text}" creada y publicada en el portal!'
                          : '¡Convocatoria "${_tituloCtrl.text}" guardada como borrador!',
                    ),
                  ),
                ],
              ),
            ),
          );
          widget.onSaved?.call();
          widget.onBack();
        } else {
          setState(() => _isSubmitting = false);
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              backgroundColor: AppTheme.danger,
              content: Text('Error al crear convocatoria. Verifica que tu sesión sea de Administrador.'),
            ),
          );
        }
      }
    }
  }

  void _abrirAgenteIA() {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => AgenteConvocatoriaScreen(
          onBack: () => Navigator.of(ctx).pop(),
          borradorInicial: {
            'tipo': _tipo,
            'modalidadInscripcion': _modalidadInscripcion,
            'titulo': _tituloCtrl.text,
            'descripcion': _descCtrl.text,
            'cuposMinEquipo': int.tryParse(_cuposMinCtrl.text) ?? 2,
            'cuposMaxEquipo': int.tryParse(_cuposMaxCtrl.text) ?? 5,
            'requisitos': _restricciones,
            'selectedDocenteIds': _selectedDocenteIds.toList(),
          },
        ),
      ),
    );
  }

  bool _validarPaso1() {
    final titulo = _tituloCtrl.text.trim();
    final desc = _descCtrl.text.trim();
    if (titulo.length < 5) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          backgroundColor: AppTheme.danger,
          content: Text('El título es obligatorio (mínimo 5 caracteres).'),
        ),
      );
      return false;
    }
    if (desc.length < 10) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          backgroundColor: AppTheme.danger,
          content: Text('La descripción es obligatoria (mínimo 10 caracteres).'),
        ),
      );
      return false;
    }
    return true;
  }

  void _irAStep(int step) {
    if (step > 1 && _currentStep == 1 && !_validarPaso1()) return;
    setState(() => _currentStep = step);
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final surfaceColor = isDark ? AppTheme.darkPaperRaised : AppTheme.paperRaised;
    final sunkenColor = isDark ? AppTheme.darkPaperSunken : AppTheme.paperSunken;
    final borderColor = isDark ? AppTheme.darkLine : AppTheme.line;
    final textColor = isDark ? AppTheme.darkInk : AppTheme.ink;
    final softColor = isDark ? AppTheme.darkInkSoft : AppTheme.inkSoft;
    final faintColor = AppTheme.inkFaint;

    const stepNames = ['Identidad', 'Plazos', 'Bases', 'Equipo'];

    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 20),
          onPressed: widget.onBack,
        ),
        centerTitle: false,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              isEditing ? 'Editar Convocatoria' : 'Nueva Convocatoria',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            Text(
              _viewModeSteps
                  ? 'Paso $_currentStep de 4 · ${stepNames[_currentStep - 1]}'
                  : 'Vista directa · Todos los campos',
              style: TextStyle(fontSize: 11, color: faintColor, fontWeight: FontWeight.w500),
            ),
          ],
        ),
        actions: [
          Container(
            margin: const EdgeInsets.only(right: 12),
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(
              color: sunkenColor,
              borderRadius: BorderRadius.circular(11),
              border: Border.all(color: borderColor),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                _ModeTogglePill(
                  label: '4 Pasos',
                  selected: _viewModeSteps,
                  surfaceColor: surfaceColor,
                  textColor: textColor,
                  softColor: softColor,
                  onTap: () => setState(() => _viewModeSteps = true),
                ),
                _ModeTogglePill(
                  label: 'Directo',
                  selected: !_viewModeSteps,
                  surfaceColor: surfaceColor,
                  textColor: textColor,
                  softColor: softColor,
                  onTap: () => setState(() => _viewModeSteps = false),
                ),
              ],
            ),
          ),
        ],
      ),
      body: Form(
        key: _formKey,
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (!isEditing) ...[
                      InkWell(
                        onTap: _abrirAgenteIA,
                        borderRadius: BorderRadius.circular(16),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              colors: isDark
                                  ? [
                                      AppTheme.seal.withValues(alpha: 0.55),
                                      AppTheme.accent.withValues(alpha: 0.18),
                                    ]
                                  : [
                                      AppTheme.primary.withValues(alpha: 0.05),
                                      AppTheme.accent.withValues(alpha: 0.12),
                                    ],
                            ),
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: AppTheme.accent.withValues(alpha: 0.35)),
                          ),
                          child: Row(
                            children: [
                              Container(
                                width: 36,
                                height: 36,
                                decoration: BoxDecoration(
                                  color: isDark ? AppTheme.accent : AppTheme.primary,
                                  borderRadius: BorderRadius.circular(11),
                                ),
                                child: const Icon(Icons.auto_awesome_rounded, color: Colors.white, size: 19),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      'Crear con Agente IA (Voz o Texto)',
                                      style: TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.bold,
                                        color: textColor,
                                      ),
                                    ),
                                    const SizedBox(height: 1),
                                    Text(
                                      'Describe el evento y la IA estructura los campos por ti',
                                      style: TextStyle(fontSize: 11, color: softColor),
                                    ),
                                  ],
                                ),
                              ),
                              Icon(Icons.chevron_right_rounded, color: softColor),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                    ],

                    if (_viewModeSteps) ...[
                      Row(
                        children: List.generate(4, (idx) {
                          final stepNum = idx + 1;
                          final active = _currentStep == stepNum;
                          final done = _currentStep > stepNum;
                          return Expanded(
                            child: Padding(
                              padding: EdgeInsets.only(right: idx < 3 ? 6 : 0),
                              child: InkWell(
                                onTap: () => _irAStep(stepNum),
                                borderRadius: BorderRadius.circular(12),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
                                  decoration: BoxDecoration(
                                    color: active ? AppTheme.accentSoft : surfaceColor,
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(
                                      color: active
                                          ? AppTheme.accent
                                          : done
                                              ? AppTheme.accent.withValues(alpha: 0.45)
                                              : borderColor,
                                      width: active ? 1.5 : 1,
                                    ),
                                  ),
                                  child: Column(
                                    children: [
                                      Text(
                                        'PASO $stepNum',
                                        style: TextStyle(
                                          fontSize: 9.5,
                                          fontWeight: FontWeight.w800,
                                          color: active || done ? AppTheme.accentDark : faintColor,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        stepNames[idx],
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.bold,
                                          color: active && isDark ? AppTheme.ink : textColor,
                                        ),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          );
                        }),
                      ),
                      const SizedBox(height: 14),
                    ],

                    // PASO 1: IDENTIDAD
                    if (!_viewModeSteps || _currentStep == 1)
                      _buildStepCard(
                        stepNumber: 1,
                        title: '1. Identidad del Evento',
                        surfaceColor: surfaceColor,
                        borderColor: borderColor,
                        textColor: textColor,
                        children: [
                          Text(
                            'Tipo de actividad',
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: textColor),
                          ),
                          const SizedBox(height: 8),
                          GridView.count(
                            crossAxisCount: 2,
                            shrinkWrap: true,
                            physics: const NeverScrollableScrollPhysics(),
                            mainAxisSpacing: 8,
                            crossAxisSpacing: 8,
                            childAspectRatio: 2.15,
                            children: [
                              _buildTipoCard('FERIA', 'Feria', 'Exposición', Icons.science_rounded, isDark, sunkenColor, borderColor, textColor, softColor),
                              _buildTipoCard('HACKATHON', 'Hackathon', 'Reto intensivo', Icons.code_rounded, isDark, sunkenColor, borderColor, textColor, softColor),
                              _buildTipoCard('CONCURSO', 'Concurso', 'Competencia', Icons.emoji_events_rounded, isDark, sunkenColor, borderColor, textColor, softColor),
                              _buildTipoCard('INVESTIGACION', 'Investigación', 'Artículos', Icons.menu_book_rounded, isDark, sunkenColor, borderColor, textColor, softColor),
                            ],
                          ),
                          const SizedBox(height: 14),
                          TextFormField(
                            controller: _tituloCtrl,
                            maxLength: 120,
                            decoration: const InputDecoration(
                              labelText: 'Título de la Convocatoria *',
                              hintText: 'Ej. Feria Científica FICCT 2026',
                              prefixIcon: Icon(Icons.title_rounded),
                            ),
                            validator: (val) {
                              if (val == null || val.trim().isEmpty) return 'El título es obligatorio';
                              if (val.trim().length < 5) return 'Mínimo 5 caracteres';
                              return null;
                            },
                          ),
                          const SizedBox(height: 10),
                          TextFormField(
                            controller: _descCtrl,
                            maxLines: 4,
                            decoration: const InputDecoration(
                              labelText: 'Descripción y Objetivos *',
                              hintText: 'Detalla las metas, público objetivo y alcance...',
                              alignLabelWithHint: true,
                            ),
                            validator: (val) {
                              if (val == null || val.trim().isEmpty) return 'La descripción es obligatoria';
                              if (val.trim().length < 10) return 'Mínimo 10 caracteres';
                              return null;
                            },
                          ),
                        ],
                      ),

                    if (!_viewModeSteps) const SizedBox(height: 14),

                    // PASO 2: MODALIDAD Y PLAZOS
                    if (!_viewModeSteps || _currentStep == 2)
                      _buildStepCard(
                        stepNumber: 2,
                        title: '2. Modalidad y Plazos',
                        surfaceColor: surfaceColor,
                        borderColor: borderColor,
                        textColor: textColor,
                        children: [
                          Text(
                            'Modalidad de inscripción',
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: textColor),
                          ),
                          const SizedBox(height: 8),
                          Container(
                            padding: const EdgeInsets.all(4),
                            decoration: BoxDecoration(
                              color: sunkenColor,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: borderColor),
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: _SegmentButton(
                                    icon: Icons.groups_rounded,
                                    label: 'Grupal',
                                    selected: _modalidadInscripcion == 'GRUPAL',
                                    surfaceColor: surfaceColor,
                                    textColor: textColor,
                                    softColor: softColor,
                                    onTap: () => setState(() => _modalidadInscripcion = 'GRUPAL'),
                                  ),
                                ),
                                const SizedBox(width: 4),
                                Expanded(
                                  child: _SegmentButton(
                                    icon: Icons.person_rounded,
                                    label: 'Individual',
                                    selected: _modalidadInscripcion == 'INDIVIDUAL',
                                    surfaceColor: surfaceColor,
                                    textColor: textColor,
                                    softColor: softColor,
                                    onTap: () => setState(() => _modalidadInscripcion = 'INDIVIDUAL'),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          if (_modalidadInscripcion == 'GRUPAL') ...[
                            const SizedBox(height: 14),
                            Row(
                              children: [
                                Expanded(
                                  child: TextFormField(
                                    controller: _cuposMinCtrl,
                                    keyboardType: TextInputType.number,
                                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                                    decoration: const InputDecoration(
                                      labelText: 'Mín. Integrantes',
                                      prefixIcon: Icon(Icons.person_outline_rounded),
                                    ),
                                    validator: (val) {
                                      final n = int.tryParse(val ?? '');
                                      if (n == null || n < 1) return 'Mín 1';
                                      return null;
                                    },
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: TextFormField(
                                    controller: _cuposMaxCtrl,
                                    keyboardType: TextInputType.number,
                                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                                    decoration: const InputDecoration(
                                      labelText: 'Máx. Integrantes',
                                      prefixIcon: Icon(Icons.group_outlined),
                                    ),
                                    validator: (val) {
                                      final n = int.tryParse(val ?? '');
                                      if (n == null || n < 1) return 'Mín 1';
                                      return null;
                                    },
                                  ),
                                ),
                              ],
                            ),
                          ],
                          const SizedBox(height: 14),
                          InkWell(
                            onTap: _selectFechaCierre,
                            borderRadius: BorderRadius.circular(14),
                            child: InputDecorator(
                              decoration: const InputDecoration(
                                labelText: 'Fecha Límite de Inscripción',
                                prefixIcon: Icon(Icons.calendar_month_rounded),
                                suffixIcon: Icon(Icons.arrow_drop_down_rounded),
                              ),
                              child: Text(
                                '${_fechaCierre.day.toString().padLeft(2, '0')}/${_fechaCierre.month.toString().padLeft(2, '0')}/${_fechaCierre.year}',
                                style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5),
                              ),
                            ),
                          ),
                        ],
                      ),

                    if (!_viewModeSteps) const SizedBox(height: 14),

                    // PASO 3: BASES Y PORTADA
                    if (!_viewModeSteps || _currentStep == 3)
                      _buildStepCard(
                        stepNumber: 3,
                        title: '3. Bases, Requisitos y Portada',
                        surfaceColor: surfaceColor,
                        borderColor: borderColor,
                        textColor: textColor,
                        children: [
                          Row(
                            children: [
                              const Icon(Icons.rule_rounded, size: 17, color: AppTheme.accent),
                              const SizedBox(width: 6),
                              Text(
                                'Requisitos de Admisión',
                                style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.bold, color: textColor),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  controller: _nuevaRestriccionCtrl,
                                  decoration: const InputDecoration(
                                    hintText: 'Ej. Presentar aval firmado del tutor...',
                                    contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                                  ),
                                  onSubmitted: (_) => _agregarRestriccion(),
                                ),
                              ),
                              const SizedBox(width: 8),
                              ElevatedButton(
                                onPressed: _agregarRestriccion,
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: AppTheme.accent,
                                  foregroundColor: Colors.white,
                                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                                ),
                                child: const Icon(Icons.add_rounded, size: 18),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          if (_restricciones.isEmpty)
                            Text(
                              'No hay requisitos agregados.',
                              style: TextStyle(fontSize: 11.5, fontStyle: FontStyle.italic, color: faintColor),
                            )
                          else
                            Column(
                              children: _restricciones.asMap().entries.map((entry) {
                                final idx = entry.key;
                                final req = entry.value;
                                return Container(
                                  margin: const EdgeInsets.only(bottom: 6),
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                                  decoration: BoxDecoration(
                                    color: sunkenColor,
                                    borderRadius: BorderRadius.circular(10),
                                    border: Border.all(color: borderColor),
                                  ),
                                  child: Row(
                                    children: [
                                      const Icon(Icons.check_circle_outline_rounded, size: 15, color: AppTheme.accent),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: Text(
                                          req,
                                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: textColor),
                                        ),
                                      ),
                                      IconButton(
                                        icon: const Icon(Icons.close_rounded, size: 16, color: AppTheme.danger),
                                        padding: EdgeInsets.zero,
                                        constraints: const BoxConstraints(),
                                        tooltip: 'Eliminar requisito',
                                        onPressed: () => _eliminarRestriccion(idx),
                                      ),
                                    ],
                                  ),
                                );
                              }).toList(),
                            ),
                          const SizedBox(height: 14),
                          Text(
                            'Documento de bases (Opcional · PDF/DOCX)',
                            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.bold, color: textColor),
                          ),
                          const SizedBox(height: 8),
                          OutlinedButton.icon(
                            onPressed: _isSubmitting ? null : _seleccionarArchivoInformacion,
                            icon: const Icon(Icons.attach_file_rounded, size: 17),
                            label: Text(
                              _archivoInformacionPendiente?.name ??
                                  _archivoInformacionNombre ??
                                  'Adjuntar archivo de bases',
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          if (_archivoInformacionPendiente != null || _archivoInformacionUrl != null)
                            Align(
                              alignment: Alignment.centerRight,
                              child: TextButton.icon(
                                onPressed: () => setState(() {
                                  _archivoInformacionPendiente = null;
                                  _archivoInformacionUrl = null;
                                  _archivoInformacionNombre = null;
                                }),
                                icon: const Icon(Icons.close_rounded, size: 15, color: AppTheme.danger),
                                label: const Text('Quitar archivo', style: TextStyle(fontSize: 11.5, color: AppTheme.danger)),
                              ),
                            ),
                          const SizedBox(height: 14),
                          Text(
                            'Imagen de Portada',
                            style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.bold, color: textColor),
                          ),
                          const SizedBox(height: 8),
                          SegmentedButton<int>(
                            segments: const [
                              ButtonSegment(value: 0, label: Text('Prediseñadas', style: TextStyle(fontSize: 11))),
                              ButtonSegment(value: 1, label: Text('Por URL', style: TextStyle(fontSize: 11))),
                              ButtonSegment(value: 2, label: Text('Subir', style: TextStyle(fontSize: 11))),
                            ],
                            selected: {_modoImagen},
                            onSelectionChanged: (val) => setState(() => _modoImagen = val.first),
                          ),
                          const SizedBox(height: 10),
                          if (_modoImagen == 0)
                            SizedBox(
                              height: 76,
                              child: ListView.separated(
                                scrollDirection: Axis.horizontal,
                                itemCount: _imagenesPredeterminadas.length,
                                separatorBuilder: (_, __) => const SizedBox(width: 8),
                                itemBuilder: (context, idx) {
                                  final img = _imagenesPredeterminadas[idx];
                                  final isSel = _imagenSeleccionada == img['url'];
                                  return InkWell(
                                    onTap: () => setState(() => _imagenSeleccionada = img['url']),
                                    borderRadius: BorderRadius.circular(12),
                                    child: Container(
                                      width: 96,
                                      decoration: BoxDecoration(
                                        borderRadius: BorderRadius.circular(12),
                                        border: Border.all(
                                          color: isSel ? AppTheme.accent : borderColor,
                                          width: isSel ? 2.5 : 1,
                                        ),
                                        image: DecorationImage(
                                          image: NetworkImage(img['url']!),
                                          fit: BoxFit.cover,
                                        ),
                                      ),
                                      child: isSel
                                          ? Container(
                                              decoration: BoxDecoration(
                                                color: AppTheme.accent.withValues(alpha: 0.35),
                                                borderRadius: BorderRadius.circular(10),
                                              ),
                                              child: const Center(
                                                child: Icon(Icons.check_circle_rounded, color: Colors.white, size: 24),
                                              ),
                                            )
                                          : null,
                                    ),
                                  );
                                },
                              ),
                            )
                          else if (_modoImagen == 1) ...[
                            TextFormField(
                              controller: _urlImagenCtrl,
                              decoration: const InputDecoration(
                                labelText: 'URL de la imagen (HTTPS)',
                                hintText: 'https://ejemplo.com/portada.jpg',
                                prefixIcon: Icon(Icons.link_rounded),
                              ),
                              onChanged: (val) => setState(() => _imagenSeleccionada = val.trim()),
                            ),
                            if (_imagenSeleccionada != null && _imagenSeleccionada!.isNotEmpty) ...[
                              const SizedBox(height: 8),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(12),
                                child: Image.network(
                                  _imagenSeleccionada!,
                                  height: 100,
                                  width: double.infinity,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) => Container(
                                    height: 60,
                                    color: sunkenColor,
                                    alignment: Alignment.center,
                                    child: const Text('URL inválida o no accesible', style: TextStyle(fontSize: 11, color: AppTheme.danger)),
                                  ),
                                ),
                              ),
                            ],
                          ] else ...[
                            OutlinedButton.icon(
                              onPressed: _isUploadingImage ? null : _pickAndUploadImage,
                              icon: _isUploadingImage
                                  ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                                  : const Icon(Icons.cloud_upload_rounded),
                              label: Text(_isUploadingImage ? 'Subiendo imagen...' : 'Seleccionar Imagen del Dispositivo'),
                            ),
                            if (_imagenSeleccionada != null && _imagenSeleccionada!.isNotEmpty) ...[
                              const SizedBox(height: 8),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(12),
                                child: Image.network(
                                  _imagenSeleccionada!.startsWith('http')
                                      ? _imagenSeleccionada!
                                      : '${ApiService.baseUrl.replaceAll('/api', '')}$_imagenSeleccionada',
                                  height: 110,
                                  width: double.infinity,
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) => Container(
                                    height: 60,
                                    color: sunkenColor,
                                    alignment: Alignment.center,
                                    child: const Text('Imagen cargada localmente', style: TextStyle(fontSize: 11, color: AppTheme.accentDark)),
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ],
                      ),

                    if (!_viewModeSteps) const SizedBox(height: 14),

                    // PASO 4: DOCENTES Y PUBLICACIÓN
                    if (!_viewModeSteps || _currentStep == 4)
                      _buildStepCard(
                        stepNumber: 4,
                        title: '4. Docentes y Publicación',
                        surfaceColor: surfaceColor,
                        borderColor: borderColor,
                        textColor: textColor,
                        children: [
                          Row(
                            children: [
                              const Icon(Icons.school_rounded, size: 18, color: AppTheme.accent),
                              const SizedBox(width: 6),
                              Text(
                                'Docentes Responsables',
                                style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: textColor),
                              ),
                              const Spacer(),
                              TextButton.icon(
                                onPressed: _cargandoEncargados ? null : _showBuscarDocentesModal,
                                icon: const Icon(Icons.search_rounded, size: 16),
                                label: const Text('Buscar / Asignar', style: TextStyle(fontSize: 12)),
                              ),
                            ],
                          ),
                          if (_cargandoEncargados)
                            const Padding(
                              padding: EdgeInsets.symmetric(vertical: 8),
                              child: LinearProgressIndicator(color: AppTheme.accent),
                            )
                          else if (_selectedDocenteIds.isEmpty)
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: sunkenColor,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: borderColor),
                              ),
                              child: Text(
                                'No hay docentes asignados. Presiona "Buscar / Asignar" para seleccionar uno o varios.',
                                style: TextStyle(fontSize: 11.5, color: softColor, fontStyle: FontStyle.italic),
                              ),
                            )
                          else
                            Wrap(
                              spacing: 8,
                              runSpacing: 6,
                              children: _selectedDocenteIds.map((id) {
                                final doc = _docentesDisponibles.firstWhere(
                                  (d) => ((d['id'] as num?)?.toInt()) == id,
                                  orElse: () => {'nombre': 'Docente', 'apellido': '#$id', 'email': ''},
                                );
                                final nombre = '${doc['nombre'] ?? ""} ${doc['apellido'] ?? ""}'.trim();
                                return InputChip(
                                  avatar: CircleAvatar(
                                    backgroundColor: AppTheme.accent,
                                    child: Text(
                                      nombre.isNotEmpty ? nombre[0].toUpperCase() : 'D',
                                      style: const TextStyle(fontSize: 10, color: Colors.white, fontWeight: FontWeight.bold),
                                    ),
                                  ),
                                  label: Text(
                                    nombre.isNotEmpty ? nombre : doc['email'] ?? 'Docente',
                                    style: const TextStyle(fontSize: 11.5),
                                  ),
                                  backgroundColor: AppTheme.accentSoft,
                                  deleteIconColor: AppTheme.accentDark,
                                  onDeleted: () => setState(() => _selectedDocenteIds.remove(id)),
                                );
                              }).toList(),
                            ),
                          const SizedBox(height: 16),
                          _buildChecklistConfiguracion(
                            surfaceColor: surfaceColor,
                            sunkenColor: sunkenColor,
                            borderColor: borderColor,
                            textColor: textColor,
                            faintColor: faintColor,
                          ),
                          const SizedBox(height: 16),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            decoration: BoxDecoration(
                              color: sunkenColor,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: borderColor),
                            ),
                            child: isEditing
                                ? Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'Estado de la convocatoria',
                                        style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.bold, color: textColor),
                                      ),
                                      const SizedBox(height: 8),
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        children: [
                                          for (final est in const ['BORRADOR', 'PUBLICADA', 'FINALIZADA'])
                                            ChoiceChip(
                                              label: Text(
                                                est == 'BORRADOR'
                                                    ? 'Borrador'
                                                    : est == 'PUBLICADA'
                                                        ? 'Publicada'
                                                        : 'Finalizada',
                                                style: TextStyle(
                                                  fontWeight: FontWeight.w600,
                                                  color: _estadoEdicion == est ? Colors.white : textColor,
                                                ),
                                              ),
                                              selected: _estadoEdicion == est,
                                              selectedColor: est == 'PUBLICADA'
                                                  ? AppTheme.accent
                                                  : est == 'FINALIZADA'
                                                      ? Colors.blueGrey
                                                      : AppTheme.gold,
                                              backgroundColor: surfaceColor,
                                              checkmarkColor: Colors.white,
                                              onSelected: (_) => setState(() {
                                                _estadoEdicion = est;
                                                _publicarInmediatamente = est == 'PUBLICADA';
                                              }),
                                            ),
                                        ],
                                      ),
                                    ],
                                  )
                                : Row(
                                    children: [
                                      Icon(
                                        _publicarInmediatamente ? Icons.public_rounded : Icons.edit_note_rounded,
                                        color: _publicarInmediatamente ? AppTheme.accent : AppTheme.gold,
                                        size: 22,
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              _publicarInmediatamente ? 'Estado: Publicada' : 'Estado: Borrador',
                                              style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.bold, color: textColor),
                                            ),
                                            Text(
                                              _publicarInmediatamente
                                                  ? 'Visible para todos los estudiantes en el portal'
                                                  : 'Solo visible en el panel hasta su publicación',
                                              style: TextStyle(fontSize: 10.5, color: softColor),
                                            ),
                                          ],
                                        ),
                                      ),
                                      Switch(
                                        value: _publicarInmediatamente,
                                        activeColor: AppTheme.accent,
                                        onChanged: (val) => setState(() => _publicarInmediatamente = val),
                                      ),
                                    ],
                                  ),
                          ),
                        ],
                      ),
                  ],
                ),
              ),
            ),

            // Barra inferior fija
            Container(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
              decoration: BoxDecoration(
                color: surfaceColor,
                border: Border(top: BorderSide(color: borderColor)),
              ),
              child: SafeArea(
                top: false,
                child: Row(
                  children: [
                    if (_viewModeSteps && _currentStep > 1) ...[
                      Expanded(
                        flex: 2,
                        child: OutlinedButton(
                          onPressed: _isSubmitting ? null : () => setState(() => _currentStep--),
                          style: OutlinedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(vertical: 13),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                          ),
                          child: const Text('Anterior', style: TextStyle(fontWeight: FontWeight.bold)),
                        ),
                      ),
                      const SizedBox(width: 10),
                    ],
                    Expanded(
                      flex: 3,
                      child: ElevatedButton(
                        onPressed: _isSubmitting
                            ? null
                            : () {
                                if (_viewModeSteps && _currentStep < 4) {
                                  _irAStep(_currentStep + 1);
                                } else {
                                  if (!_validarPaso1()) {
                                    if (_viewModeSteps) setState(() => _currentStep = 1);
                                    return;
                                  }
                                  _handleSubmit();
                                }
                              },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.accent,
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        ),
                        child: _isSubmitting
                            ? const SizedBox(
                                height: 20,
                                width: 20,
                                child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                              )
                            : Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(
                                    (_viewModeSteps && _currentStep < 4)
                                        ? Icons.arrow_forward_rounded
                                        : (isEditing
                                            ? Icons.save_rounded
                                            : (_publicarInmediatamente ? Icons.publish_rounded : Icons.save_rounded)),
                                    size: 18,
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    (_viewModeSteps && _currentStep < 4)
                                        ? 'Siguiente'
                                        : (isEditing
                                            ? 'Guardar Cambios'
                                            : (_publicarInmediatamente ? 'Publicar Convocatoria' : 'Guardar Borrador')),
                                    style: const TextStyle(fontWeight: FontWeight.bold),
                                  ),
                                ],
                              ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildChecklistConfiguracion({
    required Color surfaceColor,
    required Color sunkenColor,
    required Color borderColor,
    required Color textColor,
    required Color faintColor,
  }) {
    final checks = [
      (
        label: 'Título y descripción definidos',
        ok: _tituloCtrl.text.trim().length >= 5 && _descCtrl.text.trim().length >= 10,
      ),
      (
        label: 'Fecha límite configurada',
        ok: _fechaCierre.isAfter(DateTime.now().subtract(const Duration(days: 1))),
      ),
      (
        label: 'Requisitos de admisión agregados',
        ok: _restricciones.isNotEmpty,
      ),
      (
        label: 'Docente encargado asignado',
        ok: _selectedDocenteIds.isNotEmpty,
      ),
    ];
    final completados = checks.where((c) => c.ok).length;

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: sunkenColor,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: borderColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Estado de configuración',
                style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: textColor),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: AppTheme.accentSoft,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  '$completados / 4 listo',
                  style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.bold, color: AppTheme.accentDark),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          ...checks.map(
            (c) => Padding(
              padding: const EdgeInsets.symmetric(vertical: 2.5),
              child: Row(
                children: [
                  Icon(
                    c.ok ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded,
                    size: 15,
                    color: c.ok ? AppTheme.accent : faintColor,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      c.label,
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: c.ok ? FontWeight.w600 : FontWeight.normal,
                        color: c.ok ? textColor : faintColor,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStepCard({
    required int stepNumber,
    required String title,
    required Color surfaceColor,
    required Color borderColor,
    required Color textColor,
    required List<Widget> children,
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: surfaceColor,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: borderColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                title,
                style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.bold, color: textColor),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: AppTheme.accentSoft,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  'Paso $stepNumber/4',
                  style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.bold, color: AppTheme.accentDark),
                ),
              ),
            ],
          ),
          Divider(height: 20, color: borderColor),
          ...children,
        ],
      ),
    );
  }

  Widget _buildTipoCard(
    String key,
    String label,
    String sub,
    IconData icon,
    bool isDark,
    Color sunkenColor,
    Color borderColor,
    Color textColor,
    Color softColor,
  ) {
    final active = _tipo == key;
    return InkWell(
      onTap: () {
        setState(() {
          _tipo = key;
          _modalidadInscripcion = key == 'FERIA' ? 'GRUPAL' : 'INDIVIDUAL';
        });
      },
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: active ? AppTheme.accentSoft : sunkenColor,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: active ? AppTheme.accent : borderColor,
            width: active ? 1.5 : 1,
          ),
        ),
        child: Row(
          children: [
            Container(
              width: 32,
              height: 32,
              decoration: BoxDecoration(
                color: active ? AppTheme.accent : (isDark ? AppTheme.darkPaperRaised : AppTheme.paperRaised),
                borderRadius: BorderRadius.circular(9),
              ),
              child: Icon(
                icon,
                size: 17,
                color: active ? Colors.white : softColor,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    label,
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.bold,
                      color: active && isDark ? AppTheme.ink : textColor,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  Text(
                    sub,
                    style: TextStyle(
                      fontSize: 10,
                      color: active && isDark ? AppTheme.inkSoft : softColor,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ModeTogglePill extends StatelessWidget {
  final String label;
  final bool selected;
  final Color surfaceColor;
  final Color textColor;
  final Color softColor;
  final VoidCallback onTap;

  const _ModeTogglePill({
    required this.label,
    required this.selected,
    required this.surfaceColor,
    required this.textColor,
    required this.softColor,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          color: selected ? surfaceColor : Colors.transparent,
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.bold,
            color: selected ? textColor : softColor,
          ),
        ),
      ),
    );
  }
}

class _SegmentButton extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final Color surfaceColor;
  final Color textColor;
  final Color softColor;
  final VoidCallback onTap;

  const _SegmentButton({
    required this.icon,
    required this.label,
    required this.selected,
    required this.surfaceColor,
    required this.textColor,
    required this.softColor,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 9),
        decoration: BoxDecoration(
          color: selected ? surfaceColor : Colors.transparent,
          borderRadius: BorderRadius.circular(9),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 16, color: selected ? AppTheme.accent : softColor),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.bold,
                color: selected ? textColor : softColor,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
