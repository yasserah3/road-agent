-- Road Agent ERT: lets 3ds Max's Python find the plugin (this folder holds the RoadAgentERT package).
(
	local here = getFilenamePath (getThisScriptFilename())
	python.execute ("import sys\np = r'" + here + "'\nif p not in sys.path: sys.path.insert(0, p)")
)
