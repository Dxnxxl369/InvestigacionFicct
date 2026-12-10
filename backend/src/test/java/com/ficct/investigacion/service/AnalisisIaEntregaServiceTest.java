package com.ficct.investigacion.service;

import com.ficct.investigacion.model.*;
import com.ficct.investigacion.repository.AnalisisIaEntregaRepository;
import com.ficct.investigacion.repository.EntregaTareaRepository;
import com.ficct.investigacion.repository.UserRepository;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.security.access.AccessDeniedException;

import java.io.OutputStream;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AnalisisIaEntregaServiceTest {
    @TempDir Path uploads;

    private final EntregaTareaRepository entregas = mock(EntregaTareaRepository.class);
    private final AnalisisIaEntregaRepository analisis = mock(AnalisisIaEntregaRepository.class);
    private final UserRepository usuarios = mock(UserRepository.class);
    private final TareaService tareas = mock(TareaService.class);
    private final AiTextDetector detector = mock(AiTextDetector.class);
    private AnalisisIaEntregaService service;
    private EntregaTarea entrega;

    @BeforeEach
    void preparar() {
        service = new AnalisisIaEntregaService(entregas, analisis, usuarios, tareas, detector,
                new StorageService(uploads.toString()));
        User docente = new User();
        docente.setId(2L);
        docente.setRol(Rol.DOCENTE);
        Convocatoria convocatoria = new Convocatoria();
        Tarea tarea = new Tarea();
        tarea.setConvocatoria(convocatoria);
        entrega = new EntregaTarea();
        entrega.setId(8L);
        entrega.setTarea(tarea);
        entrega.setNombreArchivo("trabajo.docx");
        entrega.setArchivoUrl("https://api.example.com/api/uploads/deadbeef_trabajo.docx");
        when(usuarios.findByEmail("docente@uagrm.edu.bo")).thenReturn(Optional.of(docente));
        when(entregas.findById(8L)).thenReturn(Optional.of(entrega));
        when(tareas.puedeDocenteGestionarTarea(convocatoria, docente)).thenReturn(true);
    }

    @Test
    void analizaDocxExistenteYReutilizaElResultado() throws Exception {
        try (XWPFDocument doc = new XWPFDocument();
             OutputStream out = Files.newOutputStream(uploads.resolve("deadbeef_trabajo.docx"))) {
            doc.createParagraph().createRun().setText("Este es un texto de prueba con contenido suficiente para analizar. ".repeat(8));
            doc.write(out);
        }
        when(analisis.findByEntregaIdAndArchivoIndice(8L, 0))
                .thenReturn(Optional.empty())
                .thenAnswer(invocation -> Optional.of(lastSaved));
        when(analisis.save(any(AnalisisIaEntrega.class))).thenAnswer(invocation -> {
            lastSaved = invocation.getArgument(0);
            return lastSaved;
        });
        when(detector.analizar(anyString())).thenReturn(
                new AiTextDetector.Resultado(new BigDecimal("74.2"), "Copyleaks", "v11.0", 90));

        var primero = service.analizar(8L, 0, "docente@uagrm.edu.bo");
        var segundo = service.analizar(8L, 0, "docente@uagrm.edu.bo");

        assertEquals(74.2, primero.porcentajeIa());
        assertEquals(primero, segundo);
        verify(detector, times(1)).analizar(anyString());
        verify(analisis, times(1)).save(any(AnalisisIaEntrega.class));
    }

    private AnalisisIaEntrega lastSaved;

    @Test
    void analizaElSegundoArchivoPdfDeUnaEntregaMultiple() throws Exception {
        entrega.setNombreArchivo("datos.csv,informe.pdf");
        entrega.setArchivoUrl("/api/uploads/deadbeef_datos.csv,/api/uploads/feedface_informe.pdf");
        try (PDDocument pdf = new PDDocument()) {
            PDPage pagina = new PDPage();
            pdf.addPage(pagina);
            try (PDPageContentStream contenido = new PDPageContentStream(pdf, pagina)) {
                contenido.beginText();
                contenido.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                contenido.newLineAtOffset(40, 700);
                contenido.showText("Informe de investigacion con suficiente contenido para la prueba. ".repeat(7));
                contenido.endText();
            }
            pdf.save(uploads.resolve("feedface_informe.pdf").toFile());
        }
        when(analisis.save(any(AnalisisIaEntrega.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(detector.analizar(anyString())).thenReturn(
                new AiTextDetector.Resultado(new BigDecimal("42.0"), "Copyleaks", "v11.0", 70));

        var resultado = service.analizar(8L, 1, "docente@uagrm.edu.bo");

        assertEquals(1, resultado.archivoIndice());
        assertEquals("informe.pdf", resultado.nombreArchivo());
        verify(detector).analizar(contains("Informe de investigacion"));
    }

    @Test
    void rechazaADocenteNoAsignadoAntesDeLeerElArchivo() {
        when(tareas.puedeDocenteGestionarTarea(any(), any())).thenReturn(false);
        assertThrows(AccessDeniedException.class,
                () -> service.analizar(8L, 0, "docente@uagrm.edu.bo"));
        verifyNoInteractions(detector);
    }

    @Test
    void rechazaArchivoFueraDelDirectorioDeSubidas() {
        entrega.setArchivoUrl("https://api.example.com/api/uploads/../../secreto.docx");
        assertThrows(IllegalArgumentException.class,
                () -> service.analizar(8L, 0, "docente@uagrm.edu.bo"));
        verifyNoInteractions(detector);
    }

    @Test
    void ponderaLosPorcentajesDeUnDocumentoLargoPorPalabrasAnalizadas() {
        when(detector.analizar(anyString()))
                .thenReturn(new AiTextDetector.Resultado(new BigDecimal("20.0"), "Copyleaks", "v11.0", 100))
                .thenReturn(new AiTextDetector.Resultado(new BigDecimal("80.0"), "Copyleaks", "v11.0", 300));

        var resultado = service.analizarTextoCompleto("palabra ".repeat(11_000));

        assertEquals(65.0, resultado.porcentajeIa().doubleValue());
        verify(detector, times(2)).analizar(argThat(parte -> parte.length() <= 80_000));
    }
}
