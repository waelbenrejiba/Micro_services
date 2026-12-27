package com.hopital.facturation.exception;

/** Traduite en HTTP 403 par {@link GestionErreurs}. */
public class AccesInterditException extends RuntimeException {

    public AccesInterditException(String message) {
        super(message);
    }
}
