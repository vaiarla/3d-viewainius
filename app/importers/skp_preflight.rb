# SketchUp pre-flight report: run inside SketchUp (Ruby API), read only.
# Opens a .skp, counts what is in it, measures components and groups, writes a JSON report, then quits.
# User-submitted models can be huge or broken: read this report before importing anything.
#
# Started by skpReport() in app/imports.mjs (a dropped .skp, or bin/viewer skp-report), which launches SketchUp with:
#   -RubyStartup <this file>   and the env vars VIEWAINIUS_SKP (input) and VIEWAINIUS_OUT (report path)
require 'json'

module ViewainiusPreflight
  M = 0.0254   # SketchUp lengths are inches

  def self.m(len) (len.to_f * M).round(3) end
  def self.size(bb) [m(bb.width), m(bb.height), m(bb.depth)] end   # SketchUp axes: width = x, height = y, depth = z (up)

  LOG = File.join(Dir.home, '.viewainius-skp.log')
  def self.log(msg) File.open(LOG, 'a') { |f| f.puts "#{Time.now.strftime('%H:%M:%S')} #{msg}" } rescue nil end

  def self.run
    log "start env skp=#{ENV['VIEWAINIUS_SKP'].inspect} out=#{ENV['VIEWAINIUS_OUT'].inspect}"
    src, out = ENV['VIEWAINIUS_SKP'], ENV['VIEWAINIUS_OUT']
    report = { 'file' => src, 'file_mb' => (File.size(src) / 1e6).round(1), 'sketchup' => Sketchup.version, 'warnings' => [] }
    t0 = Time.now
    Sketchup.open_file(src) or raise "could not open #{src}"
    model = Sketchup.active_model
    report['open_s'] = (Time.now - t0).round(1)

    # what each definition holds, including everything nested inside it (memoised)
    memo = {}
    walk = lambda do |ents|
      key = ents.respond_to?(:parent) && ents.parent.is_a?(Sketchup::ComponentDefinition) ? ents.parent : nil
      return memo[key] if key && memo[key]
      r = { 'faces' => 0, 'edges' => 0, 'instances' => 0, 'depth' => 0, 'hidden' => 0 }
      ents.each do |e|
        r['hidden'] += 1 if e.respond_to?(:hidden?) && e.hidden?
        case e
        when Sketchup::Face then r['faces'] += 1
        when Sketchup::Edge then r['edges'] += 1
        when Sketchup::Group, Sketchup::ComponentInstance
          sub = walk.call(e.definition.entities)
          r['instances'] += 1 + sub['instances']
          %w[faces edges hidden].each { |k| r[k] += sub[k] }
          r['depth'] = [r['depth'], sub['depth'] + 1].max
        end
      end
      memo[key] = r if key
      r
    end
    tot = walk.call(model.entities)
    report['totals'] = { 'faces_drawn' => tot['faces'], 'edges_drawn' => tot['edges'], 'instances' => tot['instances'],
                         'nesting_depth' => tot['depth'], 'hidden_entities' => tot['hidden'] }
    defs = model.definitions.reject(&:image?)
    report['definitions'] = { 'components' => defs.count { |d| !d.group? }, 'groups' => defs.count(&:group?),
                              'unused' => defs.count { |d| d.instances.empty? } }
    report['bounds_m'] = size(model.bounds)
    report['origin_offset_m'] = model.bounds.min.to_a.map { |v| m(v) }
    u = model.options['UnitsOptions']
    report['units'] = { 'length_unit' => %w[inches feet mm cm m yards][u['LengthUnit']] || u['LengthUnit'], 'precision' => u['LengthPrecision'] }
    report['tags'] = model.layers.map { |l| { 'name' => l.name, 'visible' => l.visible? } }
    report['materials'] = model.materials.count
    report['textures'] = model.materials.count { |mt| mt.texture }
    report['scenes'] = model.pages.map(&:name)

    # top-level objects and the most used components, with their sizes: the dimension reference
    report['top_level'] = model.entities.grep(Sketchup::Group).concat(model.entities.grep(Sketchup::ComponentInstance)).map do |e|
      { 'name' => (e.name.empty? ? e.definition.name : e.name), 'tag' => e.layer.name, 'size_m' => size(e.bounds),
        'min_m' => e.bounds.min.to_a.map { |v| m(v) }, 'faces' => walk.call(e.definition.entities)['faces'] }
    end.sort_by { |h| -h['size_m'].max }.first(80)
    report['components'] = defs.reject(&:group?).map do |d|
      { 'name' => d.name, 'instances' => d.instances.size, 'size_m' => size(d.bounds), 'faces_each' => walk.call(d.entities)['faces'] }
    end.sort_by { |h| -h['instances'] }.first(120)

    w = report['warnings']; f = tot['faces']
    w << "#{f} faces drawn: heavy (budget for the viewer is about 500 k triangles)" if f > 300_000
    w << "#{tot['hidden']} hidden entities" if tot['hidden'] > 1000
    w << "#{report['definitions']['unused']} unused definitions (purge would shrink the file)" if report['definitions']['unused'] > 20
    w << "model far from origin: #{report['origin_offset_m'].inspect} m" if report['origin_offset_m'].any? { |v| v.abs > 1000 }
    w << "nesting depth #{tot['depth']}" if tot['depth'] > 8
    report['ok'] = true
    log 'report done'
  rescue => ex
    report ||= {}; report['ok'] = false; report['error'] = "#{ex.class}: #{ex.message}"; report['at'] = ex.backtrace&.first(3)
  ensure
    log "ensure: writing #{out.inspect} ok=#{report && report['ok']} #{report && report['error']}"
    File.write(out, JSON.pretty_generate(report)) if out
    Sketchup.active_model&.close(true) rescue nil   # never save
    Sketchup.quit
  end
end

ViewainiusPreflight.log 'script loaded'
UI.start_timer(2, false) { ViewainiusPreflight.run }
