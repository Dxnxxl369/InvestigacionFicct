import 'package:flutter/material.dart';
import '../../config/app_theme.dart';
import '../../services/api_service.dart';
import '../moodle/widgets/visor_documento_screen.dart';

class JuradoEvaluacionScreen extends StatefulWidget {
  final VoidCallback? onBack;

  const JuradoEvaluacionScreen({super.key, this.onBack});

  @override
  State<JuradoEvaluacionScreen> createState() => _JuradoEvaluacionScreenState();
}

class _JuradoEvaluacionScreenState extends State<JuradoEvaluacionScreen> {
  List<Map<String, dynamic>> _grupos = [];
  Map<String, dynamic>? _detalle;
  String _filtro = 'TODOS'; // TODOS | PENDIENTES | EVALUADOS
  bool _cargando = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _cargarGrupos();
  }

  Future<void> _cargarGrupos() async {
    setState(() {
      _cargando = true;
      _error = null;
    });
    try {
      final lista = await ApiService.getMisGruposJurado();
      if (!mounted) return;
      setState(() {
        _grupos = lista;
        _cargando = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst('Exception: ', '');
        _cargando = false;
      });
    }
  }

  Future<void> _abrirGrupo(Map<String, dynamic> g) async {
    final convId = (g['convocatoriaId'] as num?)?.toInt() ?? 0;
    final tipo = (g['tipo'] ?? '').toString();
    final proyId = (g['proyectoId'] as num?)?.toInt() ?? 0;
    if (convId == 0 || proyId == 0) return;

    setState(() {
      _cargando = true;
      _error = null;
    });
    try {
      final det = await ApiService.getDetalleGrupoJurado(convId, tipo, proyId);
      if (!mounted) return;
      setState(() {
        _detalle = det;
        _cargando = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString().replaceFirst('Exception: ', '');
        _cargando = false;
      });
    }
  }

  double? _calcularNota(Map<String, dynamic> formulario, Map<String, String> valores) {
    final secciones = (formulario['secciones'] as List<dynamic>? ?? [])
        .map((s) => Map<String, dynamic>.from(s as Map))
        .toList();
    if (secciones.isEmpty) return null;

    for (final s in secciones) {
      final criterios = (s['criterios'] as List<dynamic>? ?? []);
      for (final c in criterios) {
        final cid = (c['id'] ?? '').toString();
        if (!valores.containsKey(cid) || (valores[cid] ?? '').isEmpty) {
          return null;
        }
      }
    }

    double total = 0;
    for (final s in secciones) {
      final peso = (s['peso'] as num?)?.toDouble() ?? 0;
      final criterios = (s['criterios'] as List<dynamic>? ?? []);
      final aplicables = criterios
          .map((c) => valores[(c['id'] ?? '').toString()])
          .where((v) => v != null && v != 'NA')
          .cast<String>()
          .toList();
      if (aplicables.isEmpty) continue;
      double puntos = 0;
      for (final v in aplicables) {
        puntos += v == 'R' ? 1 : (v == 'B' ? 2 : 3);
      }
      total += peso * puntos / (3.0 * aplicables.length);
    }
    return (total * 100).roundToDouble() / 100.0;
  }

  Future<void> _abrirRubricaModal() async {
    final det = _detalle;
    if (det == null) return;

    final evaluacionExistente = det['evaluacion'] as Map<String, dynamic>?;
    final yaEvaluado = evaluacionExistente != null;
    final formulario = Map<String, dynamic>.from(
      (evaluacionExistente?['formulario'] ?? det['formulario'] ?? {}) as Map,
    );
    final grupo = Map<String, dynamic>.from((det['grupo'] ?? {}) as Map);
    final secciones = (formulario['secciones'] as List<dynamic>? ?? [])
        .map((s) => Map<String, dynamic>.from(s as Map))
        .toList();

    final Map<String, String> valores = {};
    if (evaluacionExistente?['valores'] is Map) {
      (evaluacionExistente!['valores'] as Map).forEach((k, v) {
        valores[k.toString()] = v.toString();
      });
    }
    final comentariosCtrl = TextEditingController(
      text: (evaluacionExistente?['comentarios'] ?? '').toString(),
    );
    bool enviando = false;
    String? modalError;

    const opciones = [
      (valor: 'R', label: 'R', desc: 'Regular'),
      (valor: 'B', label: 'B', desc: 'Bien'),
      (valor: 'E', label: 'E', desc: 'Excelente'),
      (valor: 'NA', label: 'NA', desc: 'No aplica'),
    ];

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          final isDark = Theme.of(ctx).brightness == Brightness.dark;
          final surfaceColor = isDark ? AppTheme.darkPaperRaised : AppTheme.paperRaised;
          final sunkenColor = isDark ? AppTheme.darkPaperSunken : AppTheme.paperSunken;
          final borderColor = isDark ? AppTheme.darkLine : AppTheme.line;
          final textColor = isDark ? AppTheme.darkInk : AppTheme.ink;
          final softColor = isDark ? AppTheme.darkInkSoft : AppTheme.inkSoft;

          final notaCalc = yaEvaluado
              ? (evaluacionExistente['notaFinal'] as num?)?.toDouble()
              : _calcularNota(formulario, valores);

          return DraggableScrollableSheet(
            initialChildSize: 0.92,
            minChildSize: 0.6,
            maxChildSize: 0.96,
            expand: false,
            builder: (_, scrollCtrl) => Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: AppTheme.accentSoft,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: const Icon(Icons.workspace_premium_rounded, color: AppTheme.accent, size: 20),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              (formulario['titulo'] ?? 'Rúbrica de Evaluación').toString(),
                              style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: textColor),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            Text(
                              '${grupo['codigo'] ?? grupo['nombre'] ?? 'Proyecto'} · Nota: ${notaCalc?.toStringAsFixed(2) ?? '—'}/100',
                              style: TextStyle(fontSize: 11.5, color: softColor, fontWeight: FontWeight.w600),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.close_rounded),
                        onPressed: () => Navigator.pop(ctx),
                      ),
                    ],
                  ),
                ),
                Divider(height: 1, color: borderColor),
                Expanded(
                  child: ListView(
                    controller: scrollCtrl,
                    padding: const EdgeInsets.all(16),
                    children: [
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppTheme.accentSoft,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: AppTheme.accent.withValues(alpha: 0.3)),
                        ),
                        child: const Text(
                          'Marca en cada criterio: R = Regular, B = Bien, E = Excelente, NA = No aplica (se excluye del promedio).',
                          style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: AppTheme.accentDark),
                        ),
                      ),
                      const SizedBox(height: 14),
                      ...secciones.asMap().entries.map((entry) {
                        final idx = entry.key;
                        final sec = entry.value;
                        final criterios = (sec['criterios'] as List<dynamic>? ?? [])
                            .map((c) => Map<String, dynamic>.from(c as Map))
                            .toList();
                        final indicacion = sec['indicacion']?.toString();

                        return Container(
                          margin: const EdgeInsets.only(bottom: 14),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: surfaceColor,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: borderColor),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Expanded(
                                    child: Text(
                                      '${idx + 1}. ${sec['titulo'] ?? ''}',
                                      style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.bold, color: textColor),
                                    ),
                                  ),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                    decoration: BoxDecoration(
                                      color: sunkenColor,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      'Peso ${sec['peso'] ?? 0}%',
                                      style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: softColor),
                                    ),
                                  ),
                                ],
                              ),
                              if (indicacion != null && indicacion.trim().isNotEmpty) ...[
                                const SizedBox(height: 4),
                                Text(indicacion, style: TextStyle(fontSize: 11, fontStyle: FontStyle.italic, color: softColor)),
                              ],
                              const SizedBox(height: 10),
                              ...criterios.map((crit) {
                                final cid = (crit['id'] ?? '').toString();
                                final sel = valores[cid];
                                return Container(
                                  margin: const EdgeInsets.only(bottom: 10),
                                  padding: const EdgeInsets.all(10),
                                  decoration: BoxDecoration(
                                    color: sunkenColor,
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(color: borderColor),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        (crit['texto'] ?? '').toString(),
                                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: textColor),
                                      ),
                                      const SizedBox(height: 8),
                                      Row(
                                        children: opciones.map((op) {
                                          final isSel = sel == op.valor;
                                          return Expanded(
                                            child: Padding(
                                              padding: const EdgeInsets.symmetric(horizontal: 3),
                                              child: InkWell(
                                                onTap: yaEvaluado
                                                    ? null
                                                    : () => setModalState(() {
                                                          valores[cid] = op.valor;
                                                          modalError = null;
                                                        }),
                                                borderRadius: BorderRadius.circular(9),
                                                child: Container(
                                                  padding: const EdgeInsets.symmetric(vertical: 7),
                                                  decoration: BoxDecoration(
                                                    color: isSel ? AppTheme.accent : surfaceColor,
                                                    borderRadius: BorderRadius.circular(9),
                                                    border: Border.all(
                                                      color: isSel ? AppTheme.accent : borderColor,
                                                    ),
                                                  ),
                                                  child: Column(
                                                    children: [
                                                      Text(
                                                        op.label,
                                                        style: TextStyle(
                                                          fontSize: 12,
                                                          fontWeight: FontWeight.bold,
                                                          color: isSel ? Colors.white : textColor,
                                                        ),
                                                      ),
                                                      Text(
                                                        op.desc,
                                                        style: TextStyle(
                                                          fontSize: 9,
                                                          color: isSel ? Colors.white.withValues(alpha: 0.9) : softColor,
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
                                        }).toList(),
                                      ),
                                    ],
                                  ),
                                );
                              }),
                            ],
                          ),
                        );
                      }),
                      TextField(
                        controller: comentariosCtrl,
                        enabled: !yaEvaluado,
                        maxLines: 3,
                        decoration: const InputDecoration(
                          labelText: 'Comentarios finales (Opcional)',
                          hintText: 'Observaciones o recomendaciones para el equipo...',
                        ),
                      ),
                      if (modalError != null) ...[
                        const SizedBox(height: 10),
                        Text(modalError!, style: const TextStyle(color: AppTheme.danger, fontSize: 12, fontWeight: FontWeight.w600)),
                      ],
                      const SizedBox(height: 16),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
                  decoration: BoxDecoration(
                    color: surfaceColor,
                    border: Border(top: BorderSide(color: borderColor)),
                  ),
                  child: Row(
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Nota Final', style: TextStyle(fontSize: 11, color: softColor)),
                          Text(
                            '${notaCalc?.toStringAsFixed(2) ?? '—'} / 100',
                            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: textColor),
                          ),
                        ],
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        child: yaEvaluado
                            ? OutlinedButton(
                                onPressed: () => Navigator.pop(ctx),
                                child: const Text('Cerrar'),
                              )
                            : ElevatedButton.icon(
                                onPressed: enviando
                                    ? null
                                    : () async {
                                        for (final s in secciones) {
                                          for (final c in (s['criterios'] as List<dynamic>? ?? [])) {
                                            final cid = (c['id'] ?? '').toString();
                                            if (!valores.containsKey(cid) || valores[cid]!.isEmpty) {
                                              setModalState(() => modalError = 'Marca una opción en cada criterio antes de enviar.');
                                              return;
                                            }
                                          }
                                        }
                                        final confirmar = await showDialog<bool>(
                                          context: ctx,
                                          builder: (dCtx) => AlertDialog(
                                            title: const Text('Confirmar evaluación'),
                                            content: Text(
                                              '¿Confirmas el envío definitivo de la evaluación de ${grupo['codigo'] ?? grupo['nombre']}? Después podrás consultarla, pero no modificarla.',
                                            ),
                                            actions: [
                                              TextButton(
                                                onPressed: () => Navigator.pop(dCtx, false),
                                                child: const Text('Cancelar'),
                                              ),
                                              ElevatedButton(
                                                onPressed: () => Navigator.pop(dCtx, true),
                                                child: const Text('Enviar'),
                                              ),
                                            ],
                                          ),
                                        );
                                        if (confirmar != true) return;
                                        setModalState(() {
                                          enviando = true;
                                          modalError = null;
                                        });
                                        try {
                                          final convId = (grupo['convocatoriaId'] as num).toInt();
                                          final tipo = grupo['tipo'].toString();
                                          final proyId = (grupo['proyectoId'] as num).toInt();
                                          final evaluacion = await ApiService.enviarEvaluacionJurado(
                                            convId,
                                            tipo,
                                            proyId,
                                            valores: valores,
                                            comentarios: comentariosCtrl.text.trim(),
                                            formularioRevision: det['formularioRevision'],
                                          );
                                          if (!mounted) return;
                                          setState(() {
                                            _detalle = {...det, 'evaluacion': evaluacion};
                                            _grupos = _grupos.map((g) {
                                              if (g['convocatoriaId'] == convId &&
                                                  g['tipo'] == tipo &&
                                                  g['proyectoId'] == proyId) {
                                                return {...g, 'evaluado': true};
                                              }
                                              return g;
                                            }).toList();
                                          });
                                          if (ctx.mounted) Navigator.pop(ctx);
                                        } catch (e) {
                                          setModalState(() {
                                            enviando = false;
                                            modalError = e.toString().replaceFirst('Exception: ', '');
                                          });
                                        }
                                      },
                                icon: enviando
                                    ? const SizedBox(
                                        width: 16,
                                        height: 16,
                                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                                      )
                                    : const Icon(Icons.check_rounded, size: 18),
                                label: Text(enviando ? 'Enviando...' : 'Enviar evaluación'),
                              ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
    comentariosCtrl.dispose();
  }

  Widget _buildFiltroChip(String label, String value) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final selected = _filtro == value;
    return ChoiceChip(
      label: Text(
        label,
        style: TextStyle(
          fontWeight: FontWeight.w600,
          color: selected
              ? Colors.white
              : (isDark ? AppTheme.darkInk : AppTheme.ink),
        ),
      ),
      selected: selected,
      selectedColor: AppTheme.accent,
      backgroundColor: isDark ? AppTheme.darkPaperSunken : Colors.white,
      checkmarkColor: Colors.white,
      side: BorderSide(
        color: selected
            ? AppTheme.accent
            : (isDark ? AppTheme.darkLine : AppTheme.line),
      ),
      onSelected: (_) => setState(() => _filtro = value),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final surfaceColor = isDark ? AppTheme.darkPaperRaised : AppTheme.paperRaised;
    final sunkenColor = isDark ? AppTheme.darkPaperSunken : AppTheme.paperSunken;
    final borderColor = isDark ? AppTheme.darkLine : AppTheme.line;
    final textColor = isDark ? AppTheme.darkInk : AppTheme.ink;
    final softColor = isDark ? AppTheme.darkInkSoft : AppTheme.inkSoft;

    final filtrados = _grupos.where((g) {
      final ev = g['evaluado'] == true;
      if (_filtro == 'PENDIENTES') return !ev;
      if (_filtro == 'EVALUADOS') return ev;
      return true;
    }).toList();

    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 20),
          onPressed: () {
            if (_detalle != null) {
              setState(() => _detalle = null);
            } else if (widget.onBack != null) {
              widget.onBack!();
            } else {
              Navigator.of(context).pop();
            }
          },
        ),
        title: Text(_detalle != null ? 'Detalle del Proyecto' : 'Evaluación de Jurado'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            onPressed: _detalle != null
                ? () {
                    final g = _detalle!['grupo'] as Map<String, dynamic>?;
                    if (g != null) _abrirGrupo(g);
                  }
                : _cargarGrupos,
          ),
        ],
      ),
      body: _cargando
          ? const Center(child: CircularProgressIndicator(color: AppTheme.accent))
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.error_outline_rounded, size: 48, color: AppTheme.danger),
                        const SizedBox(height: 12),
                        Text(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        ElevatedButton(onPressed: _cargarGrupos, child: const Text('Reintentar')),
                      ],
                    ),
                  ),
                )
              : _detalle == null
                  ? Column(
                      children: [
                        SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
                          child: Row(
                            children: [
                              _buildFiltroChip('Todos (${_grupos.length})', 'TODOS'),
                              const SizedBox(width: 8),
                              _buildFiltroChip('Pendientes (${_grupos.where((g) => g['evaluado'] != true).length})', 'PENDIENTES'),
                              const SizedBox(width: 8),
                              _buildFiltroChip('Evaluados (${_grupos.where((g) => g['evaluado'] == true).length})', 'EVALUADOS'),
                            ],
                          ),
                        ),
                        Expanded(
                          child: filtrados.isEmpty
                              ? Center(
                                  child: Padding(
                                    padding: const EdgeInsets.all(24),
                                    child: Text(
                                      _grupos.isEmpty
                                          ? 'Aún no tienes proyectos asignados para evaluar.'
                                          : 'No hay proyectos en este filtro.',
                                      style: TextStyle(color: softColor),
                                      textAlign: TextAlign.center,
                                    ),
                                  ),
                                )
                              : RefreshIndicator(
                                  onRefresh: _cargarGrupos,
                                  child: ListView.separated(
                                    padding: const EdgeInsets.all(16),
                                    itemCount: filtrados.length,
                                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                                    itemBuilder: (_, idx) {
                                      final g = filtrados[idx];
                                      final ev = g['evaluado'] == true;
                                      return Card(
                                        child: InkWell(
                                          borderRadius: BorderRadius.circular(20),
                                          onTap: () => _abrirGrupo(g),
                                          child: Padding(
                                            padding: const EdgeInsets.all(16),
                                            child: Column(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              children: [
                                                Row(
                                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                                  children: [
                                                    Expanded(
                                                      child: Text(
                                                        (g['convocatoriaTitulo'] ?? '').toString(),
                                                        style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: softColor),
                                                        maxLines: 1,
                                                        overflow: TextOverflow.ellipsis,
                                                      ),
                                                    ),
                                                    Container(
                                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                                      decoration: BoxDecoration(
                                                        color: (ev ? AppTheme.accent : AppTheme.gold).withValues(alpha: 0.15),
                                                        borderRadius: BorderRadius.circular(999),
                                                      ),
                                                      child: Text(
                                                        ev ? 'Evaluado' : 'Pendiente',
                                                        style: TextStyle(
                                                          fontSize: 10.5,
                                                          fontWeight: FontWeight.bold,
                                                          color: ev ? AppTheme.accentDark : AppTheme.gold,
                                                        ),
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                                const SizedBox(height: 8),
                                                Row(
                                                  children: [
                                                    const Icon(Icons.groups_rounded, size: 18, color: AppTheme.accent),
                                                    const SizedBox(width: 8),
                                                    Expanded(
                                                      child: Text(
                                                        (g['codigo'] ?? g['nombre'] ?? 'Proyecto').toString(),
                                                        style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: textColor),
                                                      ),
                                                    ),
                                                    Icon(Icons.chevron_right_rounded, color: softColor),
                                                  ],
                                                ),
                                                if ((g['nombre'] ?? '').toString().isNotEmpty &&
                                                    g['codigo'] != null) ...[
                                                  const SizedBox(height: 2),
                                                  Text(
                                                    g['nombre'].toString(),
                                                    style: TextStyle(fontSize: 12.5, color: softColor),
                                                  ),
                                                ],
                                              ],
                                            ),
                                          ),
                                        ),
                                      );
                                    },
                                  ),
                                ),
                        ),
                      ],
                    )
                  : _buildDetalleView(surfaceColor, sunkenColor, borderColor, textColor, softColor),
    );
  }

  Widget _buildDetalleView(
    Color surfaceColor,
    Color sunkenColor,
    Color borderColor,
    Color textColor,
    Color softColor,
  ) {
    final det = _detalle!;
    final grupo = Map<String, dynamic>.from((det['grupo'] ?? {}) as Map);
    final tareas = (det['tareas'] as List<dynamic>? ?? [])
        .map((t) => Map<String, dynamic>.from(t as Map))
        .toList();
    final evaluacion = det['evaluacion'] as Map<String, dynamic>?;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  (grupo['convocatoriaTitulo'] ?? '').toString(),
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppTheme.accent),
                ),
                const SizedBox(height: 4),
                Text(
                  '${grupo['codigo'] ?? grupo['nombre'] ?? 'Proyecto'}',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: textColor),
                ),
                if ((grupo['nombre'] ?? '').toString().isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(grupo['nombre'].toString(), style: TextStyle(fontSize: 13, color: softColor)),
                ],
                const SizedBox(height: 8),
                Wrap(
                  spacing: 12,
                  runSpacing: 4,
                  children: [
                    if (det['materia'] != null)
                      Text('Materia: ${det['materia']}', style: TextStyle(fontSize: 12, color: softColor)),
                    if (det['docente'] != null)
                      Text('Docente: ${det['docente']}', style: TextStyle(fontSize: 12, color: softColor)),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.description_rounded, color: AppTheme.accent, size: 19),
                    const SizedBox(width: 8),
                    Text(
                      'Documentación para el jurado',
                      style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.bold, color: textColor),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  'Tareas habilitadas para vista de jurados y archivos entregados por el equipo.',
                  style: TextStyle(fontSize: 11.5, color: softColor),
                ),
                const SizedBox(height: 12),
                if (tareas.isEmpty)
                  Text('No hay tareas marcadas para jurados.', style: TextStyle(fontSize: 12.5, color: softColor))
                else
                  Builder(builder: (_) {
                    final bibTareas = tareas.where((t) => t['publicarEnBiblioteca'] == true).toList();
                    final otrasTareas = tareas.where((t) => t['publicarEnBiblioteca'] != true).toList();
                    final principales = bibTareas.isNotEmpty ? bibTareas : tareas;
                    final secundarias = bibTareas.isNotEmpty ? otrasTareas : <Map<String, dynamic>>[];

                    Widget buildTareaCard(Map<String, dynamic> t, {bool destacada = false}) {
                      final entregas = (t['entregas'] as List<dynamic>? ?? [])
                          .map((e) => Map<String, dynamic>.from(e as Map))
                          .toList();
                      final modNom = (t['moduloTitulo'] ?? '').toString().trim();
                      return Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: destacada ? AppTheme.accent.withValues(alpha: 0.08) : sunkenColor,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: destacada ? AppTheme.accent.withValues(alpha: 0.45) : borderColor,
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    (t['titulo'] ?? '').toString(),
                                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: textColor),
                                  ),
                                ),
                                if (destacada)
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: AppTheme.accent.withValues(alpha: 0.16),
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: const Text(
                                      'Biblioteca',
                                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: AppTheme.accent),
                                    ),
                                  ),
                              ],
                            ),
                            if (modNom.isNotEmpty) ...[
                              const SizedBox(height: 2),
                              Text('Plantilla: $modNom', style: TextStyle(fontSize: 10.5, color: softColor)),
                            ],
                            if ((t['descripcion'] ?? '').toString().isNotEmpty) ...[
                              const SizedBox(height: 4),
                              Text(t['descripcion'].toString(), style: TextStyle(fontSize: 11.5, color: softColor)),
                            ],
                            const SizedBox(height: 8),
                            if (entregas.isEmpty)
                              Text('Sin archivos entregados por este equipo.', style: TextStyle(fontSize: 11.5, color: softColor))
                            else
                              ...entregas.map((e) {
                                final rawUrls = (e['archivoUrl'] ?? '').toString();
                                final rawNames = (e['nombreArchivo'] ?? '').toString();
                                final urls = rawUrls.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();
                                final names = rawNames.split(',').map((s) => s.trim()).toList();
                                return Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text((e['estudiante'] ?? 'Equipo').toString(), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: textColor)),
                                    if ((e['comentario'] ?? '').toString().isNotEmpty)
                                      Text(e['comentario'].toString(), style: TextStyle(fontSize: 11, color: softColor)),
                                    if (urls.isEmpty)
                                      Text('Entrega sin archivo adjunto.', style: TextStyle(fontSize: 11, color: softColor))
                                    else
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 6,
                                        children: urls.asMap().entries.map((entry) {
                                          final i = entry.key;
                                          final url = entry.value;
                                          final nombre = (i < names.length && names[i].isNotEmpty)
                                              ? names[i]
                                              : 'Archivo ${i + 1}';
                                          return ActionChip(
                                            avatar: const Icon(Icons.picture_as_pdf_rounded, size: 16, color: AppTheme.accent),
                                            label: Text(nombre, style: const TextStyle(fontSize: 11.5)),
                                            onPressed: () => VisorDocumentoScreen.abrir(
                                              context,
                                              titulo: nombre,
                                              url: url,
                                            ),
                                          );
                                        }).toList(),
                                      ),
                                  ],
                                );
                              }),
                          ],
                        ),
                      );
                    }

                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        ...principales.map((t) => buildTareaCard(t, destacada: bibTareas.isNotEmpty)),
                        if (secundarias.isNotEmpty)
                          Theme(
                            data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                            child: ExpansionTile(
                              tilePadding: EdgeInsets.zero,
                              title: Text(
                                'Ver otras tareas y plantilla del grupo (${secundarias.length})',
                                style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: softColor),
                              ),
                              children: secundarias.map((t) => buildTareaCard(t)).toList(),
                            ),
                          ),
                      ],
                    );
                  }),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Evaluación del grupo', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: textColor)),
                      const SizedBox(height: 2),
                      Text(
                        evaluacion != null
                            ? 'Evaluado · Nota final: ${evaluacion['notaFinal']}/100'
                            : 'Pendiente de evaluación con rúbrica',
                        style: TextStyle(fontSize: 12, color: softColor),
                      ),
                    ],
                  ),
                ),
                ElevatedButton.icon(
                  onPressed: _abrirRubricaModal,
                  icon: const Icon(Icons.workspace_premium_rounded, size: 17),
                  label: Text(evaluacion != null ? 'Ver evaluación' : 'Calificar'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 30),
      ],
    );
  }
}
