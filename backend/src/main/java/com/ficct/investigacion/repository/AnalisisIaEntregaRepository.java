package com.ficct.investigacion.repository;

import com.ficct.investigacion.model.AnalisisIaEntrega;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface AnalisisIaEntregaRepository extends JpaRepository<AnalisisIaEntrega, Long> {
    Optional<AnalisisIaEntrega> findByEntregaIdAndArchivoIndice(Long entregaId, int archivoIndice);
    List<AnalisisIaEntrega> findByEntregaIdOrderByArchivoIndiceAsc(Long entregaId);
}
