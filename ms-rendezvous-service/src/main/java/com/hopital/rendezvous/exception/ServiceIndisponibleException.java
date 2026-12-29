package com.hopital.rendezvous.exception;

/** Traduite en HTTP 503 par {@link GestionErreurs}. */
public class ServiceIndisponibleException extends RuntimeException {

    public ServiceIndisponibleException(String message) {
        super(message);
    }
}
