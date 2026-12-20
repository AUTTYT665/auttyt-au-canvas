const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const sandbox = { window: {} };
for (const file of ['project-media.js', 'project-convert.js'])
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), sandbox);
const { ProjectMedia, ProjectConvert } = sandbox.window;

test('an imported group retains its child positions, edge handles and original media across save and replacement', () => {
  const original = 'data:image/png;base64,QUJD';
  const replacement = 'data:image/png;base64,REVG';
  const ref = 'package://assets/original.png';
  const workflow = {
    canvasName: '小样',
    flow: {
      nodes: [
        {
          id: 'group',
          type: 'groupNode',
          position: { x: 400, y: -50 },
          data: { groupMemberIds: ['a', 'b'] },
        },
        {
          id: 'a',
          type: 'imageNode',
          parentId: 'group',
          position: { x: 15, y: 20 },
          data: { imageUrl: ref },
        },
        {
          id: 'b',
          type: 'generateNode',
          parentId: 'group',
          position: { x: 350, y: 60 },
          data: { imageUrl: ref, results: [{ url: ref }] },
        },
      ],
      edges: [{ id: 'e', source: 'a', target: 'b', targetHandle: 'ref:1' }],
      viewport: { x: 20, y: -3, zoom: 0.4 },
    },
  };
  assert.throws(() => ProjectMedia.resolveWorkflow(workflow, {}), /缺少/);
  const restored = ProjectMedia.resolveWorkflow(workflow, { [ref]: original });
  const { graph, view, name } = ProjectConvert.convert(restored);
  assert.equal(name, '小样');
  assert.equal(graph.nodes[2].x, 750);
  assert.equal(graph.nodes[2].y, 10);
  assert.equal(graph.edges[0].targetHandle, 'ref:1');
  const stored = ProjectMedia.pack(graph, view);
  assert.equal(stored.mediaPool.urls.length, 1);
  assert.equal(graph.nodes[1].data.image, original);
  const loaded = ProjectMedia.unpack(structuredClone(stored));
  assert.equal(loaded.view.z, 0.4);
  const generated = loaded.graph.nodes[2];
  ProjectConvert.preserveMedia(generated, { image: replacement });
  generated.data.image = replacement;
  const reloaded = ProjectMedia.unpack(structuredClone(ProjectMedia.pack(loaded.graph, loaded.view)));
  const edited = reloaded.graph.nodes[2];
  assert.equal(edited.data.image, replacement);
  assert.equal(ProjectConvert.media(edited, edited.data.gallery[0].ref), original);
});
