package com.hopital.facturation.exception;

/** Traduite en HTTP 404 par {@link GestionErreurs}. */
public class RessourceIntrouvableException extends RuntimeException {

    public RessourceIntrouvableException(String message) {
        super(message);
    }
}
