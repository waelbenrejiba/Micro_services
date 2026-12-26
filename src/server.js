require("dotenv").config();
const os = require("os");
const app = require("./app");
const connectDB = require("./config/database");
const { demarrerRenvoi } = require("./services/kafkaService");

const PORT = Number(process.env.PORT || 8084);
const APP_NAME = "ms-consultation-service";

if (!process.env.JWT_SECRET || !process.env.MONGO_URI) {
    console.error("JWT_SECRET et MONGO_URI sont obligatoires (fichier .env)");
    process.exit(1);
}

// Inscription dans Eureka, pour que la gateway trouve le service
const inscrireEureka = () => {
    if (!process.env.EUREKA_URL) return console.log("Eureka désactivé (EUREKA_URL vide)");

    const { Eureka } = require("eureka-js-client");
    const url = new URL(process.env.EUREKA_URL);
    const ip = Object.values(os.networkInterfaces()).flat()
        .find((i) => i.family === "IPv4" && !i.internal)?.address || "127.0.0.1";

    const client = new Eureka({
        instance: {
            app: APP_NAME,
            instanceId: `${APP_NAME}:${ip}:${PORT}`,
            hostName: ip,
            ipAddr: ip,
            port: { $: PORT, "@enabled": true },
            vipAddress: APP_NAME,
            dataCenterInfo: {
                "@class": "com.netflix.appinfo.InstanceInfo$DefaultDataCenterInfo",
                name: "MyOwn",
            },
        },
        eureka: {
            host: url.hostname,
            port: url.port || 8761,
            servicePath: "/eureka/apps/",
            maxRetries: 10,
            requestRetryDelay: 3000,
        },
    });
    client.start((err) => err && console.error("Eureka :", err.message));

    // Désinscription à l'arrêt
    for (const signal of ["SIGINT", "SIGTERM"]) {
        process.once(signal, () => client.stop(() => process.exit(0)));
    }
};

connectDB().then(() => {
    app.listen(PORT, () => {
        console.log(`${APP_NAME} démarré sur le port ${PORT}`);
        inscrireEureka();
        demarrerRenvoi();
    });
});