from pathlib import Path
from fastapi import FastAPI, HTTPException
import joblib
import pandas as pd
import numpy as np
from sklearn.metrics import (
    mean_squared_error,
    mean_absolute_error,
    r2_score
)
BASE_DIR = Path(__file__).resolve().parent

RUTA_MODELO = (
    BASE_DIR / "models" / "modelo_cupcake_entrenado.joblib"
)

# Cargar el modelo entrenado en Google Colab
modelo_exportado = joblib.load(RUTA_MODELO)

pipeline = modelo_exportado["pipeline"]
columnas_X = modelo_exportado["columnas_X"]

# Crear el microservicio
app = FastAPI(
    title="Puro Relleno Cupcake - Machine Learning",
    description="API para la predicción de demanda mensual",
    version="1.0.0"
)


@app.get("/")
def inicio():
    return {
        "mensaje": "Microservicio de Machine Learning operativo"
    }


@app.get("/health")
def verificar_estado():
    return {
        "estado": "ok",
        "modelo_cargado": True,
        "algoritmo": "Random Forest Regressor"
    }


@app.get("/modelo")
def informacion_modelo():
    return {
        "algoritmo": "Random Forest Regressor",
        "variable_objetivo": "unidades_vendidas_mes",
        "cantidad_variables": len(columnas_X),
        "variables_entrada": [str(c) for c in columnas_X]
    }

@app.get("/prediccion")
def predecir_demanda(periodo: str | None = None):

    # Leer el historial sintetico
    ruta_dataset = BASE_DIR / "data" / "DATASET-CUPCAKE.xlsx"
    pedidos = pd.read_excel(ruta_dataset)

    # Preparar fechas de entrega
    pedidos["fecha_entrega"] = pd.to_datetime(
        pedidos["fecha_entrega"]
    )

    pedidos["fecha_mes"] = (
        pedidos["fecha_entrega"]
        .dt.to_period("M")
        .dt.to_timestamp()
    )

    # Obtener el catalogo de productos
    productos = pedidos[
        ["id_producto", "nombre_producto", "categoria"]
    ].drop_duplicates(subset=["id_producto"])

    # Calcular la demanda mensual
    observado = (
        pedidos.groupby(
            ["id_producto", "fecha_mes"],
            as_index=False
        )
        .agg(
            unidades_vendidas_mes=("cantidad_unidades", "sum")
        )
    )

    # Completar los meses sin pedidos
    meses = pd.date_range(
        pedidos["fecha_mes"].min(),
        pedidos["fecha_mes"].max(),
        freq="MS"
    )

    indice = pd.MultiIndex.from_product(
        [productos["id_producto"], meses],
        names=["id_producto", "fecha_mes"]
    ).to_frame(index=False)

    mensual = (
        indice.merge(productos, on="id_producto")
        .merge(
            observado,
            on=["id_producto", "fecha_mes"],
            how="left"
        )
    )

    mensual["unidades_vendidas_mes"] = (
        mensual["unidades_vendidas_mes"].fillna(0)
    )

# Calcular la evolucion historica mensual
    historico = (
        mensual.groupby("fecha_mes", as_index=False)
        .agg(
            unidades=("unidades_vendidas_mes", "sum")
        )
        .sort_values("fecha_mes")
    )

    historico["periodo"] = (
        historico["fecha_mes"].dt.strftime("%Y-%m")
    )

    historico["unidades"] = (
        historico["unidades"].astype(int)
    )

    historial_mensual = historico[
        ["periodo", "unidades"]
    ].to_dict(orient="records")

# Evaluar el modelo con el periodo de prueba 2026
    evaluacion = mensual.sort_values(
        ["id_producto", "fecha_mes"]
    ).copy()

    evaluacion["anio"] = evaluacion["fecha_mes"].dt.year
    evaluacion["mes"] = evaluacion["fecha_mes"].dt.month

    evaluacion["mes_sen"] = np.sin(
        2 * np.pi * evaluacion["mes"] / 12
    )

    evaluacion["mes_cos"] = np.cos(
        2 * np.pi * evaluacion["mes"] / 12
    )

    grupo = evaluacion.groupby(
        "id_producto"
    )["unidades_vendidas_mes"]

    for n in (1, 2, 3, 12):
        evaluacion[f"ventas_hace_{n}_meses"] = grupo.shift(n)

    evaluacion["promedio_3_meses"] = grupo.transform(
        lambda x: x.shift(1).rolling(3).mean()
    )

    evaluacion["promedio_6_meses"] = grupo.transform(
        lambda x: x.shift(1).rolling(6).mean()
    )

    prueba = evaluacion[
        evaluacion["anio"] == 2026
    ].dropna(
        subset=columnas_X + ["unidades_vendidas_mes"]
    ).copy()

    y_real = prueba["unidades_vendidas_mes"]

    y_predicha = np.maximum(
        0,
        pipeline.predict(prueba[columnas_X])
    )

    prueba["unidades_predichas"] = y_predicha

    # Calcular metricas del modelo cargado
    metricas = {
        "rmse": round(float(np.sqrt(
            mean_squared_error(y_real, y_predicha)
        )), 3),
        "mae": round(float(
            mean_absolute_error(y_real, y_predicha)
        ), 3),
        "r2": round(float(
            r2_score(y_real, y_predicha)
        ), 3),
        "registros_evaluados": len(prueba)
    }

    # Comparar demanda mensual observada y estimada
    comparacion = (
        prueba.groupby("fecha_mes", as_index=False)
        .agg(
            observado=("unidades_vendidas_mes", "sum"),
            estimado=("unidades_predichas", "sum")
        )
        .sort_values("fecha_mes")
    )

    comparacion["periodo"] = (
        comparacion["fecha_mes"].dt.strftime("%Y-%m")
    )

    comparacion["estimado"] = (
        comparacion["estimado"].round(2)
    )

    comparacion_mensual = comparacion[
        ["periodo", "observado", "estimado"]
    ].to_dict(orient="records")

    # Determinar los periodos disponibles
    ultimo_mes = mensual["fecha_mes"].max()

    primer_mes = ultimo_mes + pd.offsets.MonthBegin(1)

    periodos_disponibles = pd.date_range(
        start=primer_mes,
        periods=6,
        freq="MS"
    )

    periodos_validos = {
        fecha.strftime("%Y-%m"): fecha
        for fecha in periodos_disponibles
    }

    if periodo is None:
        periodo = primer_mes.strftime("%Y-%m")

    if periodo not in periodos_validos:
        raise HTTPException(
            status_code=422,
            detail={
                "mensaje": "Periodo fuera del rango disponible.",
                "periodos_disponibles": list(periodos_validos)
            }
        )

    fecha_objetivo = periodos_validos[periodo]

    historial = mensual.copy()

    meses_a_predecir = pd.date_range(
        start=primer_mes,
        end=fecha_objetivo,
        freq="MS"
    )

    # Generar pronosticos de forma recursiva
    for fecha_futura in meses_a_predecir:

        futuro = productos.copy()
        futuro["fecha_mes"] = fecha_futura
        futuro["unidades_vendidas_mes"] = np.nan

        datos = pd.concat(
            [historial, futuro],
            ignore_index=True
        ).sort_values(["id_producto", "fecha_mes"])

        # Variables de calendario
        datos["anio"] = datos["fecha_mes"].dt.year
        datos["mes"] = datos["fecha_mes"].dt.month

        datos["mes_sen"] = np.sin(
            2 * np.pi * datos["mes"] / 12
        )

        datos["mes_cos"] = np.cos(
            2 * np.pi * datos["mes"] / 12
        )

        # Variables historicas
        g = datos.groupby(
            "id_producto"
        )["unidades_vendidas_mes"]

        for n in (1, 2, 3, 12):
            datos[f"ventas_hace_{n}_meses"] = g.shift(n)

        datos["promedio_3_meses"] = g.transform(
            lambda x: x.shift(1).rolling(3).mean()
        )

        datos["promedio_6_meses"] = g.transform(
            lambda x: x.shift(1).rolling(6).mean()
        )

        entradas = datos[
            datos["fecha_mes"] == fecha_futura
        ].copy()

        # Ejecutar el modelo entrenado
        predicciones = pipeline.predict(
            entradas[columnas_X]
        )

        entradas["unidades_predichas"] = np.rint(
            np.maximum(0, predicciones)
        ).astype(int)

        # Incorporar la estimacion al historial temporal
        futuro_estimado = entradas[
            [
                "id_producto",
                "nombre_producto",
                "categoria",
                "fecha_mes",
                "unidades_predichas"
            ]
        ].rename(
            columns={
                "unidades_predichas": "unidades_vendidas_mes"
            }
        )

        historial = pd.concat(
            [historial, futuro_estimado],
            ignore_index=True
        )

    entradas = entradas.sort_values(
        "unidades_predichas",
        ascending=False
    )
    # Preparar la respuesta JSON
    resultados = entradas[
        [
            "id_producto",
            "nombre_producto",
            "categoria",
            "unidades_predichas"
        ]
    ].to_dict(orient="records")

    return {
        "algoritmo": "Random Forest Regressor",
        "periodo": fecha_futura.strftime("%Y-%m"),
        "meses_anticipacion": len(meses_a_predecir),
        "periodos_disponibles": list(periodos_validos),
        "tipo_pronostico": (
            "Directo"
            if len(meses_a_predecir) == 1
            else "Recursivo"
        ),        
        "origen_datos": "Historial sintetico",
        "total_productos": len(resultados),
        "total_unidades_estimadas": int(
            entradas["unidades_predichas"].sum()
        ),
        "historial_mensual": historial_mensual,

        "comparacion_mensual": comparacion_mensual,
        "metricas": metricas,

        "predicciones": resultados
    }