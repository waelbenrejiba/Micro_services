package com.hopital.rendezvous.exception;

/** Traduite en HTTP 401 par {@link GestionErreurs}. */
public class NonAuthentifieException extends RuntimeException {

    public NonAuthentifieException(String message) {
        super(message);
    }
}
