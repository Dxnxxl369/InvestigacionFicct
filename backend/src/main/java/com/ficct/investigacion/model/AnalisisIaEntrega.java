package com.ficct.investigacion.model;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "entrega_analisis_ia", uniqueConstraints =
        @UniqueConstraint(columnNames = {"entrega_id", "archivo_indice"}))
public class AnalisisIaEntrega {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "entrega_id", nullable = false)
    private EntregaTarea entrega;

    @Column(name = "archivo_indice", nullable = false)
    private int archivoIndice;

    @Column(name = "archivo_url", nullable = false, columnDefinition = "TEXT")
    private String archivoUrl;

    @Column(name = "nombre_archivo", nullable = false, length = 500)
    private String nombreArchivo;

    @Column(name = "hash_sha256", nullable = false, length = 64)
    private String hashSha256;

    @Column(name = "porcentaje_ia", nullable = false, precision = 5, scale = 1)
    private BigDecimal porcentajeIa;

    @Column(name = "proveedor", nullable = false, length = 40)
    private String proveedor;

    @Column(name = "version_modelo", length = 80)
    private String versionModelo;

    @Column(name = "analizado_en", nullable = false)
    private LocalDateTime analizadoEn;

    public Long getId() { return id; }
    public EntregaTarea getEntrega() { return entrega; }
    public void setEntrega(EntregaTarea entrega) { this.entrega = entrega; }
    public int getArchivoIndice() { return archivoIndice; }
    public void setArchivoIndice(int archivoIndice) { this.archivoIndice = archivoIndice; }
    public String getArchivoUrl() { return archivoUrl; }
    public void setArchivoUrl(String archivoUrl) { this.archivoUrl = archivoUrl; }
    public String getNombreArchivo() { return nombreArchivo; }
    public void setNombreArchivo(String nombreArchivo) { this.nombreArchivo = nombreArchivo; }
    public String getHashSha256() { return hashSha256; }
    public void setHashSha256(String hashSha256) { this.hashSha256 = hashSha256; }
    public BigDecimal getPorcentajeIa() { return porcentajeIa; }
    public void setPorcentajeIa(BigDecimal porcentajeIa) { this.porcentajeIa = porcentajeIa; }
    public String getProveedor() { return proveedor; }
    public void setProveedor(String proveedor) { this.proveedor = proveedor; }
    public String getVersionModelo() { return versionModelo; }
    public void setVersionModelo(String versionModelo) { this.versionModelo = versionModelo; }
    public LocalDateTime getAnalizadoEn() { return analizadoEn; }
    public void setAnalizadoEn(LocalDateTime analizadoEn) { this.analizadoEn = analizadoEn; }
}
