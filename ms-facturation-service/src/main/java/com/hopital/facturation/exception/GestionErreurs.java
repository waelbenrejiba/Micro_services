package com.hopital.facturation.exception;

import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Toutes les erreurs sortent au même format JSON (RFC 9457, "problem detail").
 * Les 400 (paramètre ou corps illisible) sont déjà gérés par la classe mère.
 */
@RestControllerAdvice
public class GestionErreurs extends ResponseEntityExceptionHandler {

    @ExceptionHandler(RessourceIntrouvableException.class)
    public ProblemDetail introuvable(RessourceIntrouvableException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler(AccesInterditException.class)
    public ProblemDetail interdit(AccesInterditException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.FORBIDDEN, e.getMessage());
    }

    @ExceptionHandler(FactureDejaPayeeException.class)
    public ProblemDetail dejaPayee(FactureDejaPayeeException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
    }

    /** Deux paiements simultanés de la même facture : le second est refusé. */
    @ExceptionHandler(OptimisticLockingFailureException.class)
    public ProblemDetail paiementSimultane(OptimisticLockingFailureException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
                "Cette facture vient d'être modifiée par quelqu'un d'autre, rechargez-la");
    }
}
