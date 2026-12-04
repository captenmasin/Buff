const vertexSource = `
attribute vec2 position;
varying vec2 uv;
void main() {
    uv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
}`;

const fragmentSource = `
precision highp float;
uniform sampler2D photo;
uniform vec2 resolution;
uniform vec2 imageSize;
uniform float time;
uniform vec3 night;
uniform vec3 violet;
uniform vec3 acid;
varying vec2 uv;

vec2 imageUV(vec2 p) {
    float screenAspect = resolution.x / resolution.y;
    float photoAspect = imageSize.x / imageSize.y;
    vec2 scale = vec2(min(screenAspect / photoAspect, 1.0), min(photoAspect / screenAspect, 1.0));
    return (p - 0.5) * scale + 0.5;
}
float noise(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
    vec2 p = vec2(uv.x, 1.0 - uv.y);
    vec3 original = texture2D(photo, imageUV(p)).rgb;
    float sweep = sin(p.x * 3.0 + p.y * 2.6 - time * 1.1);
    float field = smoothstep(-0.65, 0.8, sweep);
    vec2 grid = resolution / 7.0;
    vec2 cell = floor(p * grid);
    vec2 center = (cell + 0.5) / grid;
    vec3 sampleColor = texture2D(photo, imageUV(center)).rgb;
    float grain = noise(cell);
    float dissolve = smoothstep(grain - 0.18, grain + 0.18, field);
    float luminance = dot(sampleColor, vec3(0.2126, 0.7152, 0.0722));
    vec3 block = mix(night, mix(violet, acid, luminance), luminance * 0.75 + 0.25);
    vec2 within = fract(p * grid);
    float inset = step(0.10, within.x) * step(within.x, 0.90) * step(0.10, within.y) * step(within.y, 0.90);
    vec3 pixelated = mix(original * 0.68, block, inset * 0.85);
    gl_FragColor = vec4(mix(original, pixelated, dissolve * 0.88), 1.0);
}`;

export function startMosaicScan(
    canvas: HTMLCanvasElement,
    image: HTMLImageElement,
    {onReady, isPaused}: {onReady: (ready: boolean) => void; isPaused: () => boolean},
): () => void {
    const gl = canvas.getContext('webgl', {alpha: false, antialias: false, depth: false});
    if (!gl) return () => {};

    let animation = 0;
    let disposed = false;
    let initialized = false;
    let elapsed = 0;
    let previous: number | null = null;
    let lastDraw = -Infinity;
    let lastTime = -1;
    let texture: WebGLTexture | null = null;
    const shaders: WebGLShader[] = [];
    const program = gl.createProgram();
    const buffer = gl.createBuffer();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function stop(): void {
        if (disposed) return;
        disposed = true;
        cancelAnimationFrame(animation);
        image.removeEventListener('load', initialize);
        canvas.removeEventListener('webglcontextlost', contextLost);
        if (texture) gl.deleteTexture(texture);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        shaders.forEach(shader => gl.deleteShader(shader));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        onReady(false);
    }

    function contextLost(): void {
        stop();
    }

    function compile(type: number, source: string): void {
        const shader = gl.createShader(type);
        if (!shader) throw new Error('Shader unavailable');
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('Shader compilation failed');
        gl.attachShader(program, shader);
    }

    function initialize(): void {
        if (disposed || initialized || !image.naturalWidth) return;
        initialized = true;

        try {
            if (!program || !buffer) throw new Error('Graphics unavailable');
            compile(gl.VERTEX_SHADER, vertexSource);
            compile(gl.FRAGMENT_SHADER, fragmentSource);
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Shader linking failed');
            gl.useProgram(program);
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
            const position = gl.getAttribLocation(program, 'position');
            gl.enableVertexAttribArray(position);
            gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
            texture = gl.createTexture();
            if (!texture) throw new Error('Texture unavailable');
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
            gl.uniform1i(gl.getUniformLocation(program, 'photo'), 0);
            gl.uniform2f(gl.getUniformLocation(program, 'imageSize'), image.naturalWidth, image.naturalHeight);
            const styles = getComputedStyle(canvas);
            for (const name of ['night', 'violet', 'acid']) {
                const color = parseInt(styles.getPropertyValue(`--brand-${name}`).trim().slice(1), 16);
                gl.uniform3f(gl.getUniformLocation(program, name), ((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255);
            }
            animation = requestAnimationFrame(draw);
        } catch {
            stop();
        }
    }

    function draw(now: number): void {
        if (disposed) return;
        const reduced = reduceMotion.matches || document.documentElement.hasAttribute('data-reduce-motion');
        const delta = previous === null ? 0 : Math.min(now - previous, 100);
        previous = now;
        if (!isPaused() && !reduced && !document.hidden) elapsed += delta;

        if (!document.hidden && now - lastDraw >= 1000 / 30) {
            const width = canvas.clientWidth;
            const height = canvas.clientHeight;
            if (width && height) {
                const ratio = Math.min(window.devicePixelRatio || 1, 2);
                const resized = canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio);
                const time = reduced ? 0 : elapsed / 1000;
                if (resized) {
                    canvas.width = Math.round(width * ratio);
                    canvas.height = Math.round(height * ratio);
                }
                if (resized || time !== lastTime) {
                    gl.viewport(0, 0, canvas.width, canvas.height);
                    gl.uniform2f(gl.getUniformLocation(program, 'resolution'), width, height);
                    gl.uniform1f(gl.getUniformLocation(program, 'time'), time);
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                    if (lastTime === -1) onReady(true);
                    lastTime = time;
                }
            }
            lastDraw = now;
        }
        animation = requestAnimationFrame(draw);
    }

    canvas.addEventListener('webglcontextlost', contextLost);
    if (image.complete) initialize();
    else image.addEventListener('load', initialize, {once: true});

    return stop;
}
