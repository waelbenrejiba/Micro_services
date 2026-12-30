package com.hopital.facturation.exception;

/** Traduite en HTTP 409 par {@link GestionErreurs}. */
public class FactureDejaPayeeException extends RuntimeException {

    public FactureDejaPayeeException(String message) {
        super(message);
    }
}
