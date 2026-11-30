-- Road Agent ERT: lets 3ds Max's Python find the plugin (this folder holds the RoadAgentERT package).
(
	local here = substituteString (substituteString (trimRight (getFilenamePath (getThisScriptFilename())) "\\/") "\\" "/") "'" "\\'"
	python.execute ("import sys\np = '" + here + "'\nif p not in sys.path: sys.path.insert(0, p)")
)
