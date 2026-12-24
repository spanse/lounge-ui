// The small helpers that turn what a computer says into words.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, run } from '../../support/scripts.mjs';

const { gpuName } = run(['core/page/sounds.js', ...everything()], 'gpuName');

test('finds the name of the GPU in what each browser calls its WebGL renderer', () => {
  for (const [renderer, name] of [
    ['ANGLE (AMD, AMD Radeon RX 9070 XT (0x00007550) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'AMD Radeon RX 9070 XT'],
    ['ANGLE (NVIDIA GeForce GTX 1060 6GB Direct3D11 vs_5_0 ps_5_0)', 'NVIDIA GeForce GTX 1060 6GB'], // Jellyfin Media Player
    ['ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)', 'Mesa Intel(R) UHD Graphics 620 (KBL GT2)'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'Apple M2'],
    ['Radeon R9 200 Series, or similar', 'Radeon R9 200 Series'],
    ['Adreno (TM) 740', 'Adreno (TM) 740'],
    ['Apple GPU', 'Apple GPU'],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'SwiftShader'],
    ['', ''],
    [undefined, ''],
  ])
    assert.equal(gpuName(renderer), name);
});
