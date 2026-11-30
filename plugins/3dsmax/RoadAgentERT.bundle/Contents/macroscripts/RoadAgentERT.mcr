-- Road Agent ERT: Customize > Customize User Interface > Category "Road Agent" > "Road Agent ERT"
-- (put it on a toolbar, a menu or a shortcut).
macroScript RoadAgentERT
	category:"Road Agent"
	buttonText:"Road Agent ERT"
	toolTip:"Road Agent ERT: bake light floor by floor for Road Agent"
(
	on execute do
	(
		local macroDir = trimRight (getFilenamePath (getThisScriptFilename())) "\\/"
		local bundleScripts = substituteString (substituteString (trimRight ((getFilenamePath macroDir) + "scripts") "\\/") "\\" "/") "'" "\\'"
		python.execute (
			"import os, sys\n" +
			"for p in ['" + bundleScripts + "', " +
			"os.path.join(os.environ.get('ProgramData', ''), 'Autodesk', 'ApplicationPlugins', 'RoadAgentERT.bundle', 'Contents', 'scripts'), " +
			"os.path.join(os.environ.get('APPDATA', ''), 'Autodesk', 'ApplicationPlugins', 'RoadAgentERT.bundle', 'Contents', 'scripts')]:\n" +
			"    if p and os.path.isdir(os.path.join(p, 'RoadAgentERT')) and p not in sys.path:\n" +
			"        sys.path.insert(0, p)\n" +
			"import RoadAgentERT.ui as ert\n" +
			"ert.show()\n"
		)
	)
)
