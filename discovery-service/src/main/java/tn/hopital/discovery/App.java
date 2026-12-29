package tn.hopital.discovery;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.netflix.eureka.server.EnableEurekaServer;
@SpringBootApplication @EnableEurekaServer
public class App { public static void main(String[] a){ SpringApplication.run(App.class,a); } }
