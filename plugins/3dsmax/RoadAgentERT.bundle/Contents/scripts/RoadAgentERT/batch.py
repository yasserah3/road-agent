"""The background bake: runs inside 3ds Max's batch program (3dsmaxbatch.exe) on a saved copy of
the scene, started by MaxHost.start_background. It bakes each floor of the job one after another
and writes its progress to progress.json in the job folder; the plugin's window reads it every
second. A file named "stop" in the job folder stops it after the render in progress. Finished
renders are kept (each floor's store), so starting the same job again goes on where it ended.
"""
import json
import os
import time
import traceback


def _write(job, doc):
    path = os.path.join(job, 'progress.json')
    with open(path + '.part', 'w') as f:
        json.dump(dict(doc, at=time.time()), f)
    os.replace(path + '.part', path)


def run(job, host=None):
    with open(os.path.join(job, 'job.json')) as f:
        spec = json.load(f)
    from .model import Floor
    if host is None:
        from .max_host import MaxHost
        host = MaxHost()
    stop = lambda: os.path.exists(os.path.join(job, 'stop'))
    floors = [Floor.from_json(d) for d in spec['floors']]
    outputs = {d['number']: d.get('output') for d in spec['floors']}
    state = {'state': 'running', 'floors': {}, 'floor': None, 'done': 0, 'total': 1, 'text': 'Opening the scene', 'warnings': []}
    _write(job, state)
    for floor in floors:
        if outputs.get(floor.number):
            host.output_folder = lambda f, o=outputs: (os.makedirs(o[f.number], exist_ok=True), o[f.number])[1]
        state.update(floor=floor.number, done=0, total=1, text='')

        def report(done, total, text, floor=floor):
            state.update(done=done, total=total, text=text)
            _write(job, state)
        try:
            path, skipped = host.bake_floor(floor, spec['maps'], spec['detail'], report, stop, spec.get('quality', 'good'))
            state['floors'][str(floor.number)] = {'path': path, 'skipped': skipped, 'at': time.time()}
        except Exception as error:
            stopped = type(error).__name__ == 'Cancelled'
            state['floors'][str(floor.number)] = {'error': 'stopped' if stopped else (str(error) or type(error).__name__),
                                                  'trace': '' if stopped else traceback.format_exc()[-2000:]}
            if stopped:
                state['state'] = 'stopped'
                break
        _write(job, state)
    if state['state'] == 'running':
        state['state'] = 'done'
    state['text'] = ''
    _write(job, state)
    return state
