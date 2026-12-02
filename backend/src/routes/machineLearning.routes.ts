import { Router } from "express";

import { requireAuth } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/authorization.middleware";
import { AppError } from "../errors/AppError";

const router = Router();

const ML_URL =
    process.env.ML_SERVICE_URL || "http://127.0.0.1:8000";

router.get(
    "/prediccion",
    requireAuth,
    requirePermission("orders:read"),
    async (req, res, next) => {
        try {
            const url = new URL(`${ML_URL}/prediccion`);

            if (typeof req.query.periodo === "string") {
                url.searchParams.set(
                    "periodo",
                    req.query.periodo
                );
            }

            const respuesta = await fetch(
                url.toString(),
                {
                    method: "GET",
                    signal: AbortSignal.timeout(60000),
                }
            );

            if (respuesta.status === 422) {
                res.status(422).json(await respuesta.json());
                return;
            }

            if (!respuesta.ok) {
                throw new AppError(
                    502,
                    "El servicio de prediccion devolvio un error."
                );
            }

            const datos = await respuesta.json();

            res.status(200).json(datos);

        } catch (error) {
            if (error instanceof AppError) {
                next(error);
                return;
            }

            next(
                new AppError(
                    503,
                    "El servicio de Machine Learning no esta disponible."
                )
            );
        }
    }
);

export default router;