package com.hopital.rendezvous.exception;

/** Traduite en HTTP 409 par {@link GestionErreurs}. */
public class ConflitRendezVousException extends RuntimeException {

    public ConflitRendezVousException(String message) {
        super(message);
    }
}
