/**
 * Test image of a projector: a grid, its diagonals and circle and the name of
 * the output, to line it up with the real surface.
 */

const COLOR = '#e8b339';

const SIZE = 512;
const CELLS = 8;

export function testCard(name: string): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const context = canvas.getContext('2d');
    if (context === null) {
        return canvas;
    }
    context.fillStyle = '#101114';
    context.fillRect(0, 0, SIZE, SIZE);
    context.strokeStyle = '#6b6e75';
    context.lineWidth = 2;
    for (let line = 1; line < CELLS; line++) {
        const at = (line * SIZE) / CELLS;
        context.beginPath();
        context.moveTo(at, 0);
        context.lineTo(at, SIZE);
        context.moveTo(0, at);
        context.lineTo(SIZE, at);
        context.stroke();
    }
    context.strokeStyle = COLOR;
    context.lineWidth = 8;
    context.strokeRect(4, 4, SIZE - 8, SIZE - 8);
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(SIZE, SIZE);
    context.moveTo(SIZE, 0);
    context.lineTo(0, SIZE);
    context.stroke();
    context.beginPath();
    context.arc(SIZE / 2, SIZE / 2, SIZE * 0.36, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#101114';
    context.fillRect(SIZE * 0.2, SIZE * 0.34, SIZE * 0.6, SIZE * 0.32);
    context.fillStyle = COLOR;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = '500 40px system-ui, sans-serif';
    context.fillText(name, SIZE / 2, SIZE / 2, SIZE * 0.56);
    return canvas;
}
