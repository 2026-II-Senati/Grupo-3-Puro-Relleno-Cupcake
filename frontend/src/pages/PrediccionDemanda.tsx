import { useState } from 'react';
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    PieChart,
    Pie,
    Cell,
    Legend,
    LabelList,
    LineChart,
    Line,
    Brush
} from 'recharts';
import { authorizedFetch } from '../services/authorizedFetch';
import './PrediccionDemanda.css';

interface ProductoPredicho {
    id_producto: string;
    nombre_producto: string;
    categoria: string;
    unidades_predichas: number;
}

interface ResultadoPrediccion {
    algoritmo: string;
    periodo: string;
    meses_anticipacion: number;
    periodos_disponibles: string[];
    tipo_pronostico: string;
    origen_datos: string;
    total_productos: number;
    total_unidades_estimadas: number;
    predicciones: ProductoPredicho[];

    comparacion_mensual: {
        periodo: string;
        observado: number;
        estimado: number;
    }[];

    metricas: {
        rmse: number;
        mae: number;
        r2: number;
        registros_evaluados: number;
    };

    historial_mensual: {
        periodo: string;
        unidades: number;
    }[];

}

export function PrediccionDemanda() {
    const [datos, setDatos] =
        useState<ResultadoPrediccion | null>(null);

    const [cargando, setCargando] = useState(false);
    const [error, setError] = useState('');
    const [producto, setProducto] = useState('');

    const [categoria, setCategoria] = useState('');

    const [periodo, setPeriodo] = useState('');

    const [periodosDisponibles, setPeriodosDisponibles] =
        useState<string[]>([]);
    async function generarPrediccion() {
        setCargando(true);
        setError('');
        setDatos(null);
        setProducto('');
        setCategoria('');

        try {
            const ruta = periodo
                ? `/api/v1/ml/prediccion?periodo=${encodeURIComponent(periodo)}`
                : '/api/v1/ml/prediccion';

            const respuesta = await authorizedFetch(ruta);

            if (!respuesta.ok) {
                throw new Error(
                    'No se pudo consultar el servicio de predicción.'
                );
            }

            const resultado: ResultadoPrediccion =
                await respuesta.json();

            setDatos(resultado);

            setPeriodosDisponibles(
                resultado.periodos_disponibles
            );

            setPeriodo(resultado.periodo);

        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : 'Error al generar la predicción.'
            );
        } finally {
            setCargando(false);
        }
    }

    const productos = datos?.predicciones ?? [];

    const categorias = [
        ...new Set(productos.map(p => p.categoria))
    ].sort();

    const productosPorCategoria = productos.filter(
        p => !categoria || p.categoria === categoria
    );

    const filtrados = productosPorCategoria.filter(
        p => !producto || p.id_producto === producto
    );
    function exportarCSV() {
        if (!datos || filtrados.length === 0) {
            return;
        }

        const encabezados = [
            'Periodo',
            'Codigo',
            'Producto',
            'Categoria',
            'Unidades estimadas',
            'Tipo de pronostico',
            'Origen de datos'
        ];

        const filas = filtrados.map(p => [
            datos.periodo,
            p.id_producto,
            p.nombre_producto,
            p.categoria,
            p.unidades_predichas,
            datos.tipo_pronostico,
            datos.origen_datos
        ]);

        const contenido = [encabezados, ...filas]
            .map(fila =>
                fila.map(valor =>
                    `"${String(valor).replace(/"/g, '""')}"`
                ).join(';')
            )
            .join('\r\n');

        const archivo = new Blob(
            ['\uFEFF', contenido],
            { type: 'text/csv;charset=utf-8;' }
        );

        const url = URL.createObjectURL(archivo);
        const enlace = document.createElement('a');

        enlace.href = url;
        enlace.download =
            `prediccion_demanda_${datos.periodo}.csv`;

        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    const topProductos = [...productos]
        .sort((a, b) =>
            b.unidades_predichas - a.unidades_predichas
        )
        .slice(0, 10);

    const demandaCategorias = Object.entries(
        productos.reduce<Record<string, number>>(
            (acumulado, p) => {
                acumulado[p.categoria] =
                    (acumulado[p.categoria] || 0)
                    + p.unidades_predichas;

                return acumulado;
            },
            {}
        )
    ).map(([categoria, unidades]) => ({
        categoria,
        unidades
    })).sort((a, b) => b.unidades - a.unidades);

    const coloresCategorias = [
        '#7c2d4d',
        '#c78ca3',
        '#e5afc4',
        '#c9a387'
    ];

    return (
        <div className="prc-ml-page">
            <div className="prc-ml-container">

                <header className="prc-ml-header">
                    <small>Puro Relleno Cupcake</small>
                    <h1>Predicción de demanda</h1>
                    <p>
                        Planificación de producción mediante
                        Machine Learning.
                    </p>
                </header>

                <section className="prc-ml-panel">
                    <h2>Pronóstico mensual</h2>

                    <p>
                        Estimaciones basadas en el historial
                        sintético de pedidos.
                    </p>
                    <label htmlFor="periodo-prediccion">
                        Seleccionar mes y año
                    </label>

                    <select
                        id="periodo-prediccion"
                        value={periodo}
                        disabled={cargando}
                        onChange={e => setPeriodo(e.target.value)}
                    >
                        {periodosDisponibles.length === 0 && (
                            <option value="">
                                Primer mes disponible
                            </option>
                        )}

                        {periodosDisponibles.map(p => (
                            <option key={p} value={p}>
                                {new Intl.DateTimeFormat('es-PE', {
                                    month: 'long',
                                    year: 'numeric',
                                    timeZone: 'UTC'
                                }).format(new Date(`${p}-01T00:00:00Z`))}
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        className="prc-ml-button"
                        onClick={generarPrediccion}
                        disabled={cargando}
                    >
                        {cargando
                            ? 'Generando predicción...'
                            : 'Generar predicción'}
                    </button>

                    {error && (
                        <p role="alert" className="prc-ml-error">
                            {error}
                        </p>
                    )}
                </section>

                {datos && (
                    <>
                        <div className="prc-ml-grid">

                            <div className="prc-ml-stat">
                                <span>Periodo estimado</span>
                                <strong>{datos.periodo}</strong>
                                <small>
                                    {datos.tipo_pronostico} ·
                                    {' '}{datos.meses_anticipacion}
                                    {' '}mes(es) de anticipación
                                </small>

                            </div>

                            <div className="prc-ml-stat">
                                <span>Unidades estimadas</span>
                                <strong>
                                    {datos.total_unidades_estimadas}
                                </strong>
                            </div>

                            <div className="prc-ml-stat">
                                <span>Productos evaluados</span>
                                <strong>
                                    {datos.total_productos}
                                </strong>
                            </div>

                            <div className="prc-ml-stat">
                                <span>Modelo predictivo</span>
                                <strong className="prc-ml-model">
                                    {datos.algoritmo}
                                </strong>
                            </div>

                        </div>

                        <section className="prc-ml-panel">
                            <h2>Productos con mayor demanda</h2>

                            <p>
                                Los 10 productos con mayor cantidad
                                de unidades estimadas.
                            </p>

                            <div className="prc-ml-chart-scroll">
                                <div className="prc-ml-chart-bar">
                                    <ResponsiveContainer width="100%" height={420}>
                                        <BarChart
                                            data={topProductos}
                                            layout="vertical"
                                            margin={{
                                                top: 15,
                                                right: 40,
                                                left: 10,
                                                bottom: 15
                                            }}
                                        >
                                            <CartesianGrid
                                                strokeDasharray="3 3"
                                                horizontal={false}
                                            />

                                            <XAxis
                                                type="number"
                                                allowDecimals={false}
                                            />

                                            <YAxis
                                                type="category"
                                                dataKey="nombre_producto"
                                                width={230}
                                                interval={0}
                                                tick={{ fontSize: 12 }}
                                            />

                                            <Tooltip
                                                cursor={{ fill: '#fff0f5' }}
                                            />

                                            <Bar
                                                dataKey="unidades_predichas"
                                                name="Unidades estimadas"
                                                fill="#7c2d4d"
                                                radius={[0, 6, 6, 0]}
                                                barSize={22}
                                            >
                                                <LabelList
                                                    dataKey="unidades_predichas"
                                                    position="right"
                                                    fill="#7c2d4d"
                                                    fontSize={12}
                                                />
                                            </Bar>
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>
                        </section>

                        <section className="prc-ml-panel">
                            <h2>Distribución de demanda por categoría</h2>

                            <p>
                                Participación de cada categoría en
                                el pronóstico mensual.
                            </p>

                            <ResponsiveContainer width="100%" height={350}>
                                <PieChart>
                                    <Pie
                                        data={demandaCategorias}
                                        dataKey="unidades"
                                        nameKey="categoria"
                                        cx="50%"
                                        cy="45%"
                                        innerRadius={75}
                                        outerRadius={115}
                                        paddingAngle={3}
                                    >
                                        {demandaCategorias.map((item, index) => (
                                            <Cell
                                                key={item.categoria}
                                                fill={
                                                    coloresCategorias[
                                                    index % coloresCategorias.length
                                                    ]
                                                }
                                            />
                                        ))}
                                    </Pie>

                                    <Tooltip />
                                    <Legend />
                                </PieChart>
                            </ResponsiveContainer>
                        </section>

                        <section className="prc-ml-panel">
                            <h2>Detalle de predicciones</h2>
                            <label htmlFor="filtro-categoria">
                                Filtrar categoría
                            </label>

                            <select
                                id="filtro-categoria"
                                value={categoria}
                                onChange={e => {
                                    setCategoria(e.target.value);
                                    setProducto('');
                                }}
                            >
                                <option value="">
                                    Todas las categorías
                                </option>

                                {categorias.map(c => (
                                    <option key={c} value={c}>
                                        {c}
                                    </option>
                                ))}
                            </select>
                            <label htmlFor="filtro-producto">
                                Filtrar producto
                            </label>

                            <select
                                id="filtro-producto"
                                value={producto}
                                onChange={e =>
                                    setProducto(e.target.value)
                                }
                            >
                                <option value="">
                                    Todos los productos
                                </option>

                                {productosPorCategoria.map(p => (
                                    <option
                                        key={p.id_producto}
                                        value={p.id_producto}
                                    >
                                        {p.nombre_producto}
                                    </option>
                                ))}
                            </select>
                            <p className="prc-ml-resultados">
                                Mostrando {filtrados.length} de {productos.length}
                                {' '}productos · Total estimado de la selección:
                                {' '}
                                <strong>
                                    {filtrados.reduce(
                                        (total, p) => total + p.unidades_predichas,
                                        0
                                    )} unidades
                                </strong>
                            </p>
                            <div className="prc-ml-exportar">
                                <button
                                    type="button"
                                    className="prc-ml-button"
                                    onClick={exportarCSV}
                                    disabled={filtrados.length === 0}
                                >
                                    Descargar predicciones (CSV)
                                </button>
                            </div>
                            <div className="prc-ml-table-wrap">
                                <table className="prc-ml-table">
                                    <thead>
                                        <tr>
                                            <th>Código</th>
                                            <th>Producto</th>
                                            <th>Categoría</th>
                                            <th>Unidades estimadas</th>
                                        </tr>
                                    </thead>

                                    <tbody>
                                        {filtrados.map(p => (
                                            <tr key={p.id_producto}>
                                                <td>{p.id_producto}</td>
                                                <td>{p.nombre_producto}</td>
                                                <td>{p.categoria}</td>
                                                <td>
                                                    {p.unidades_predichas}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                        <section className="prc-ml-panel">
                            <h2>Evolución histórica de la demanda</h2>

                            <p>
                                Unidades mensuales registradas en el
                                historial sintético de pedidos.
                            </p>

                            <ResponsiveContainer width="100%" height={380}>
                                <LineChart
                                    data={datos.historial_mensual}
                                    margin={{
                                        top: 15,
                                        right: 25,
                                        left: 5,
                                        bottom: 10
                                    }}
                                >
                                    <CartesianGrid
                                        strokeDasharray="3 3"
                                        stroke="#ead2dc"
                                    />

                                    <XAxis
                                        dataKey="periodo"
                                        tick={{ fontSize: 11 }}
                                        minTickGap={40}
                                    />

                                    <YAxis
                                        allowDecimals={false}
                                        tick={{ fontSize: 12 }}
                                    />

                                    <Tooltip />

                                    <Legend />

                                    <Line
                                        type="linear"
                                        dataKey="unidades"
                                        name="Unidades registradas"
                                        stroke="#7c2d4d"
                                        strokeWidth={3}
                                        dot={false}
                                        activeDot={{ r: 6 }}
                                    />

                                    <Brush
                                        dataKey="periodo"
                                        height={30}
                                        stroke="#c78ca3"
                                        fill="#fff9fb"
                                        travellerWidth={10}
                                    />
                                </LineChart>
                            </ResponsiveContainer>

                            <small>
                                Fuente: DATASET-CUPCAKE.xlsx.
                                Historial sintético de uso académico.
                            </small>
                        </section>
                        <section className="prc-ml-panel">
                            <h2>Demanda observada vs. estimada</h2>

                            <p>
                                Comparación mensual del periodo de prueba:
                                enero a octubre de 2026.
                            </p>

                            <ResponsiveContainer width="100%" height={380}>
                                <LineChart
                                    data={datos.comparacion_mensual}
                                    margin={{
                                        top: 20,
                                        right: 25,
                                        left: 5,
                                        bottom: 10
                                    }}
                                >
                                    <CartesianGrid
                                        strokeDasharray="3 3"
                                        stroke="#ead2dc"
                                    />

                                    <XAxis
                                        dataKey="periodo"
                                        tick={{ fontSize: 11 }}
                                    />

                                    <YAxis allowDecimals={false} />

                                    <Tooltip />
                                    <Legend />

                                    <Line
                                        type="linear"
                                        dataKey="observado"
                                        name="Demanda observada"
                                        stroke="#7c2d4d"
                                        strokeWidth={3}
                                        dot={{ r: 4 }}
                                    />

                                    <Line
                                        type="linear"
                                        dataKey="estimado"
                                        name="Demanda estimada"
                                        stroke="#d99035"
                                        strokeWidth={3}
                                        strokeDasharray="5 4"
                                        dot={{ r: 4 }}
                                    />
                                </LineChart>
                            </ResponsiveContainer>

                            <small>
                                Evaluación con datos sintéticos y antecedentes
                                mensuales observados.
                            </small>
                        </section>

                        <section className="prc-ml-panel">
                            <h2>Evaluación del modelo</h2>

                            <p>
                                Evaluación del modelo entrenado en Google Colab,
                                calculada mediante el microservicio FastAPI
                                sobre el periodo de prueba de 2026.
                            </p>

                            <div className="prc-ml-grid">
                                <div className="prc-ml-stat">
                                    <span>RMSE</span>
                                    <strong>{datos.metricas.rmse.toFixed(3)}</strong>
                                </div>

                                <div className="prc-ml-stat">
                                    <span>MAE</span>
                                    <strong>{datos.metricas.mae.toFixed(3)}</strong>
                                </div>

                                <div className="prc-ml-stat">
                                    <span>R²</span>
                                    <strong>{datos.metricas.r2.toFixed(3)}</strong>
                                </div>
                            </div>

                            <small>
                                Evaluación académica con datos
                                sintéticos, no ventas comerciales.
                            </small>
                        </section>
                    </>
                )}

            </div>
        </div>
    );
}