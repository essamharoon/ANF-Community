# Each sync worker retains models for previously requested languages. Let
# Gunicorn replace it after completing the response, before both workers
# together exhaust the 3 GiB container. Linux ru_maxrss is in KiB.
import resource


def post_request(worker, req, environ, resp):
    if resource.getrusage(resource.RUSAGE_SELF).ru_maxrss >= 1024 * 1024:
        worker.log.info("Recycling translation worker after reaching 1 GiB")
        worker.alive = False
