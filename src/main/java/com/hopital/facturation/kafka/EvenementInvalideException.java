package com.hopital.facturation.kafka;

/** Message impossible à traiter, même plus tard : il part directement en DLT, sans nouvel essai. */
public class EvenementInvalideException extends RuntimeException {

    public EvenementInvalideException(String message) {
        super(message);
    }
}
