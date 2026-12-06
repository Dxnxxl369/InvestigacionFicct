package com.ficct.investigacion.dto;

public class PerfilUpdateRequest {

    private String fotoPerfil;
    private String descripcion;
    private String registroUniversitario;
    private String celular;

    public PerfilUpdateRequest() {
    }

    public PerfilUpdateRequest(String fotoPerfil, String descripcion) {
        this.fotoPerfil = fotoPerfil;
        this.descripcion = descripcion;
    }

    public String getFotoPerfil() {
        return fotoPerfil;
    }

    public void setFotoPerfil(String fotoPerfil) {
        this.fotoPerfil = fotoPerfil;
    }

    public String getDescripcion() {
        return descripcion;
    }

    public void setDescripcion(String descripcion) {
        this.descripcion = descripcion;
    }

    public String getRegistroUniversitario() { return registroUniversitario; }

    public void setRegistroUniversitario(String registroUniversitario) { this.registroUniversitario = registroUniversitario; }

    public String getCelular() { return celular; }

    public void setCelular(String celular) { this.celular = celular; }
}
