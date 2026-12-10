package com.ficct.investigacion.service;

import com.ficct.investigacion.dto.AnalisisIaEntregaDTO;
import com.ficct.investigacion.model.AnalisisIaEntrega;
import com.ficct.investigacion.model.EntregaTarea;
import com.ficct.investigacion.model.User;
import com.ficct.investigacion.repository.AnalisisIaEntregaRepository;
import com.ficct.investigacion.repository.EntregaTareaRepository;
import com.ficct.investigacion.repository.UserRepository;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

@Service
public class AnalisisIaEntregaService {
    private static final String UPLOAD_PREFIX = "/api/uploads/";
    private static final long MAX_BYTES = 50L * 1024 * 1024;
    private static final int MIN_CARACTERES = 255;
    private static final int CARACTERES_POR_LOTE = 80_000;

    private final EntregaTareaRepository entregaRepository;
    private final AnalisisIaEntregaRepository analisisRepository;
    private final UserRepository userRepository;
    private final TareaService tareaService;
    private final AiTextDetector detector;
    private final Path uploadRoot;

    public AnalisisIaEntregaService(EntregaTareaRepository entregaRepository,
                                    AnalisisIaEntregaRepository analisisRepository,
                                    UserRepository userRepository,
                                    TareaService tareaService,
                                    AiTextDetector detector,
                                    @Value("${app.upload.dir:uploads}") String uploadDir) {
        this.entregaRepository = entregaRepository;
        this.analisisRepository = analisisRepository;
        this.userRepository = userRepository;
        this.tareaService = tareaService;
        this.detector = detector;
        this.uploadRoot = Paths.get(uploadDir).toAbsolutePath().normalize();
    }

    @Transactional(readOnly = true)
    public List<AnalisisIaEntregaDTO> listar(Long entregaId, String userEmail) {
        EntregaTarea entrega = obtenerEntregaAutorizada(entregaId, userEmail);
        String[] urls = separar(entrega.getArchivoUrl());
        return analisisRepository.findByEntregaIdOrderByArchivoIndiceAsc(entregaId).stream()
                .filter(a -> a.getArchivoIndice() >= 0 && a.getArchivoIndice() < urls.length)
                .filter(a -> Objects.equals(a.getArchivoUrl(), urls[a.getArchivoIndice()].trim()))
                .map(AnalisisIaEntregaDTO::from)
                .toList();
    }

    @Transactional
    public AnalisisIaEntregaDTO analizar(Long entregaId, int archivoIndice, String userEmail) {
        EntregaTarea entrega = obtenerEntregaAutorizada(entregaId, userEmail);
        Archivo archivo = obtenerArchivo(entrega, archivoIndice);
        byte[] bytes = leerArchivo(archivo.ruta());
        String hash = sha256(bytes);

        AnalisisIaEntrega guardado = analisisRepository
                .findByEntregaIdAndArchivoIndice(entregaId, archivoIndice).orElse(null);
        if (guardado != null && guardado.getArchivoUrl().equals(archivo.url())
                && guardado.getHashSha256().equals(hash)) {
            return AnalisisIaEntregaDTO.from(guardado);
        }

        String texto = extraerTexto(bytes, archivo.ruta().getFileName().toString());
        if (texto.length() < MIN_CARACTERES) {
            throw new IllegalArgumentException("El archivo no contiene suficiente texto para detectar IA. Si es un PDF escaneado, necesita OCR.");
        }
        AiTextDetector.Resultado resultado = analizarTextoCompleto(texto);
        AnalisisIaEntrega analisis = guardado != null ? guardado : new AnalisisIaEntrega();
        analisis.setEntrega(entrega);
        analisis.setArchivoIndice(archivoIndice);
        analisis.setArchivoUrl(archivo.url());
        analisis.setNombreArchivo(archivo.nombre());
        analisis.setHashSha256(hash);
        analisis.setPorcentajeIa(resultado.porcentajeIa());
        analisis.setProveedor(resultado.proveedor());
        analisis.setVersionModelo(resultado.versionModelo());
        analisis.setAnalizadoEn(LocalDateTime.now());
        return AnalisisIaEntregaDTO.from(analisisRepository.save(analisis));
    }

    private EntregaTarea obtenerEntregaAutorizada(Long entregaId, String userEmail) {
        User user = userRepository.findByEmail(userEmail)
                .orElseThrow(() -> new AccessDeniedException("Usuario no autorizado."));
        EntregaTarea entrega = entregaRepository.findById(entregaId)
                .orElseThrow(() -> new IllegalArgumentException("Entrega no encontrada."));
        if (!tareaService.puedeDocenteGestionarTarea(entrega.getTarea().getConvocatoria(), user)) {
            throw new AccessDeniedException("Solo el docente encargado o un administrador puede analizar esta entrega.");
        }
        return entrega;
    }

    private Archivo obtenerArchivo(EntregaTarea entrega, int indice) {
        String[] urls = separar(entrega.getArchivoUrl());
        if (indice < 0 || indice >= urls.length || urls[indice].isBlank()) {
            throw new IllegalArgumentException("El archivo seleccionado no existe en esta entrega.");
        }
        String url = urls[indice].trim();
        String[] nombres = separar(entrega.getNombreArchivo());
        String nombre = indice < nombres.length && !nombres[indice].isBlank()
                ? nombres[indice].trim() : (nombres.length > 0 ? nombres[0].trim() : "");

        String path;
        try {
            path = URI.create(url).getPath();
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("La ruta del archivo entregado no es válida.");
        }
        if (path == null || !path.startsWith(UPLOAD_PREFIX)) {
            throw new IllegalArgumentException("Solo se pueden analizar archivos guardados en el servidor.");
        }
        String nombreGuardado = path.substring(UPLOAD_PREFIX.length());
        if (!nombreGuardado.matches("[0-9a-fA-F]{8}_[A-Za-z0-9._-]+")) {
            throw new IllegalArgumentException("La ruta del archivo entregado no es válida.");
        }
        String extension = nombreGuardado.toLowerCase(Locale.ROOT);
        if (!extension.endsWith(".pdf") && !extension.endsWith(".docx")) {
            throw new IllegalArgumentException("La detección de IA solo admite archivos PDF o DOCX.");
        }
        Path ruta = uploadRoot.resolve(nombreGuardado).normalize();
        return new Archivo(url, nombre.isBlank() ? nombreGuardado : nombre, ruta);
    }

    private byte[] leerArchivo(Path ruta) {
        try {
            Path rootReal = uploadRoot.toRealPath();
            Path rutaReal = ruta.toRealPath();
            if (!rutaReal.startsWith(rootReal) || !Files.isRegularFile(rutaReal)) {
                throw new IllegalArgumentException("El archivo entregado no está disponible.");
            }
            if (Files.size(rutaReal) > MAX_BYTES) {
                throw new IllegalArgumentException("El archivo supera el límite de 50 MB para detección de IA.");
            }
            return Files.readAllBytes(rutaReal);
        } catch (IOException e) {
            throw new IllegalArgumentException("No se pudo leer el archivo entregado.");
        }
    }

    private String extraerTexto(byte[] bytes, String nombre) {
        try {
            String texto;
            if (nombre.toLowerCase(Locale.ROOT).endsWith(".docx")) {
                try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(bytes));
                     XWPFWordExtractor extractor = new XWPFWordExtractor(doc)) {
                    texto = extractor.getText();
                }
            } else {
                try (PDDocument pdf = Loader.loadPDF(bytes)) {
                    texto = new PDFTextStripper().getText(pdf);
                }
            }
            return texto == null ? "" : texto.replace('\u0000', ' ').trim();
        } catch (Exception e) {
            throw new IllegalArgumentException("No se pudo extraer texto del PDF o DOCX.");
        }
    }

    AiTextDetector.Resultado analizarTextoCompleto(String texto) {
        BigDecimal sumaPonderada = BigDecimal.ZERO;
        long palabrasTotales = 0;
        String proveedor = "";
        String modelo = "";
        for (String parte : dividirTexto(texto)) {
            AiTextDetector.Resultado resultado = detector.analizar(parte);
            if (resultado.palabrasAnalizadas() <= 0) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                        "El servicio de detección no informó cuántas palabras analizó.");
            }
            sumaPonderada = sumaPonderada.add(resultado.porcentajeIa()
                    .multiply(BigDecimal.valueOf(resultado.palabrasAnalizadas())));
            palabrasTotales += resultado.palabrasAnalizadas();
            proveedor = resultado.proveedor();
            modelo = resultado.versionModelo();
        }
        BigDecimal porcentaje = sumaPonderada.divide(BigDecimal.valueOf(palabrasTotales), 1, RoundingMode.HALF_UP);
        return new AiTextDetector.Resultado(porcentaje, proveedor, modelo, Math.toIntExact(palabrasTotales));
    }

    private List<String> dividirTexto(String texto) {
        List<String> partes = new ArrayList<>();
        int inicio = 0;
        while (texto.length() - inicio > CARACTERES_POR_LOTE) {
            int limite = inicio + CARACTERES_POR_LOTE;
            int corte = texto.lastIndexOf(' ', limite);
            if (corte < inicio + CARACTERES_POR_LOTE / 2) corte = limite;
            partes.add(texto.substring(inicio, corte).trim());
            inicio = corte;
        }
        String restante = texto.substring(inicio).trim();
        if (restante.length() < MIN_CARACTERES && !partes.isEmpty()) {
            partes.set(partes.size() - 1, partes.get(partes.size() - 1) + " " + restante);
        } else if (!restante.isEmpty()) {
            partes.add(restante);
        }
        return partes;
    }

    private String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 no disponible.", e);
        }
    }

    private String[] separar(String valor) {
        return valor == null || valor.isBlank() ? new String[0] : Arrays.stream(valor.split(",", -1))
                .map(String::trim).toArray(String[]::new);
    }

    private record Archivo(String url, String nombre, Path ruta) {}
}
