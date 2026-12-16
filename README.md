# Peso

**Peso** es una aplicación web instalable para registrar mediciones de peso, ya sea conectando una balanza Bluetooth compatible o anotándolas manualmente. Permite organizar los registros por persona y consultar un historial e indicadores orientativos.

## Funcionalidades

- **Pesadas:** conecta una balanza Bluetooth LE compatible o registra el peso manualmente en kilogramos o libras.
- **Historial:** consulta las mediciones guardadas para el perfil activo.
- **Reportes:** consulta el IMC y su referencia adulta, estimaciones de metabolismo basal y gasto energético diario, peso actual y objetivo, y la diferencia entre ambos. La gráfica compara las últimas mediciones con el objetivo; todos los indicadores son orientativos y no sustituyen la evaluación de un profesional de salud.
- **Perfiles:** administra varias personas en el mismo dispositivo, con datos opcionales como estatura, edad, actividad y peso objetivo.
- **Privacidad local:** los perfiles y las pesadas se guardan en el almacenamiento del navegador de este dispositivo; no se sincronizan con una cuenta o servicio en la nube.
- **Instalable:** incluye un manifiesto para añadir la aplicación a la pantalla de inicio en navegadores compatibles.

## Uso de Bluetooth

La conexión requiere un navegador que admita Bluetooth Low Energy y acceso a la aplicación mediante HTTPS. La compatibilidad depende del navegador, el sistema operativo y el modelo de balanza. En Android, se recomienda abrirla con Chrome y conectar la balanza desde **Peso**, no desde los ajustes Bluetooth del teléfono.

Si el modelo utiliza un formato de medición no compatible, la aplicación puede detectarlo sin poder leer su peso. El registro manual sigue disponible.

## Empezar en desarrollo

Requisitos: Node.js y pnpm.

```bash
pnpm install
pnpm dev
```

Abre [http://localhost:3000](http://localhost:3000) en el navegador.

Para comprobar los tipos de TypeScript:

```bash
pnpm exec tsc --noEmit
```

## Tecnología

- Next.js 16 y React 19
- TypeScript
- Web Bluetooth API
- Almacenamiento local del navegador
- Progressive Web App (PWA)

## Datos y privacidad

Los datos se almacenan localmente en el navegador. Borrar los datos del sitio o cambiar de navegador o dispositivo puede hacer que dejen de estar disponibles. La aplicación incluye una migración local de registros anteriores; conserva el origen de los datos durante ese proceso.

## Aviso de salud

El IMC, las referencias adultas, el metabolismo basal y el gasto energético diario son estimaciones generales. No constituyen un diagnóstico, una recomendación médica ni una meta de peso personal.
