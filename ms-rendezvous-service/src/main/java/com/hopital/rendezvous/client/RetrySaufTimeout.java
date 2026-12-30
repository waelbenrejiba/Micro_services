package com.hopital.rendezvous.client;

import feign.FeignException;

import java.net.SocketTimeoutException;
import java.util.function.Predicate;

/**
 * Réessayer est utile après une coupure brève ou une erreur 5xx, mais pas après
 * un timeout : on doublerait les 2 s d'attente au lieu de répondre vite.
 */
public class RetrySaufTimeout implements Predicate<Throwable> {

    @Override
    public boolean test(Throwable erreur) {
        if (!(erreur instanceof FeignException feign)) {
            return false;
        }
        boolean erreurClient = feign.status() >= 400 && feign.status() < 500;
        return !erreurClient && !(feign.getCause() instanceof SocketTimeoutException);
    }
}
