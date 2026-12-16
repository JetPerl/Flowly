require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'IosQuickLook'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = 'MIT'
  s.author         = 'Flowly'
  s.homepage       = 'https://flowly.local'
  s.platforms      = {
    :ios => '15.1',
  }
  s.source         = { git: '' }

  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'QuickLook'

  s.static_framework = true
  s.source_files = '**/*.swift'
end

