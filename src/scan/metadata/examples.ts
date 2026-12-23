// copied from the docs of each format

/** https://docs.fabricmc.net/develop/loader/fabric-mod-json, snippets put together */
export const fabricExample = `{
"schemaVersion": 1,
"id": "example-mod",
"version": "1.0.0",
"name": "Example Mod",
"description": "This is an example description! Tell everyone what your mod is about!",
"contact": {
    "homepage": "https://fabricmc.net",
    "sources": "https://github.com/FabricMC/fabric-example-mod"
},
"authors": [
    "Me!",
    {
        "name": "Tiny Potato",
        "contact": {
          "homepage": "https://fabricmc.net",
          "sources": "https://github.com/FabricMC/fabric-example-mod"
        }
    }
],
"license": "CC0-1.0",
"icon": "assets/example-mod/icon.png",
"environment": "*",
"entrypoints": {
"main": [
    "net.fabricmc.example.ExampleMod",
    "net.fabricmc.example.ExampleMod::handle"
]
},
"jars": [
   {
      "file": "nested/vendor/dependency.jar"
   }
],
"depends": {
    "example-mod": "*",
    "minecraft": [
        "26.1",
        "26.1.1"
    ]
},
"suggests": {
    "another-mod": ">1.0.0"
}
}`;

/**
 * https://github.com/QuiltMC/rfcs/blob/main/specification/0002-quilt.mod.json.md
 * "Example", shortened. The comment is theirs.
 */
export const quiltExample = `{
    "schema_version": 1,
    "quilt_loader": {
        "group": "org.quiltmc",
        "id": "example_mod",
        "version": "1.0.0",
        "entrypoints": {
            "main": [
                "org.quiltmc.examplemod.impl.ExampleMod",
                "org.quiltmc.examplemod.impl.ExampleModNetworking"
            ],
            // Since we only have a single client endpoint, no array is needed.
            "client": "org.quiltmc.examplemod.impl.client.ExampleModClient"
        },
        "depends": [
            "quilt_networking_api",
            "quilt_rendering_api",
            {
                "id": "modmenu",
                "environment": "client"
            }
        ],
        "breaks": [
            {
                "id": "sodium",
                "reason": "Sodium does not implement the Quilt Rendering API.",
                "unless": "indium"
            },
            {
                "id": "some_random_library",
                "reason": "Contain game-breaking bugs",
                "versions": [
                    "1.5.3",
                    "1.2.7",
                    "1.8.3"
                ]
            }
        ],
        "metadata": {
            "name": "Quilt Example Mod",
            "description": "An example mod for the Quilt ecosystem.",
            "contributors": {
                "Haven King": "Developer"
            },
            "contact": {
                "homepage": "https://quiltmc.org/"
            },
            "license": "CC0-1.0",
            "icon": "assets/modid/icon.png"
        }
    },
    "mixin": [
        "modid.mixins.json"
    ]
}`;

/** https://docs.minecraftforge.net/en/latest/gettingstarted/modfiles/ */
export const forgeExample = `modLoader="javafml"
loaderVersion="[52,)"

license="All Rights Reserved"
issueTrackerURL="https://github.com/MinecraftForge/MinecraftForge/issues"
showAsResourcePack=false
clientSideOnly=false

[[mods]]
  modId="examplemod"
  version="1.0.0.0"
  displayName="Example Mod"
  updateJSONURL="https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json"
  displayURL="https://minecraftforge.net"
  logoFile="logo.png"
  credits="I'd like to thank my mother and father."
  authors="Author"
  description='''
  Lets you craft dirt into diamonds. This is a traditional mod that has existed for eons. It is ancient. The holy Notch created it. Jeb rainbowfied it. Dinnerbone made it upside down. Etc.
  '''
  displayTest="MATCH_VERSION"

[[dependencies.examplemod]]
  modId="forge"
  mandatory=true
  versionRange="[52,)"
  ordering="NONE"
  side="BOTH"

[[dependencies.examplemod]]
  modId="minecraft"
  mandatory=true
  versionRange="[1.21.1,)"
  ordering="NONE"
  side="BOTH"
`;

/**
 * template of the NeoForge MDK, placeholders filled in
 * https://github.com/NeoForgeMDKs/MDK-1.21.1-ModDevGradle/blob/main/src/main/templates/META-INF/neoforge.mods.toml
 */
export const neoForgeExample = `modLoader="javafml" #mandatory
loaderVersion="[1,)" #mandatory
license="All Rights Reserved"
#issueTrackerURL="https://change.me.to.your.issue.tracker.example.invalid/" #optional
[[mods]] #mandatory
modId="examplemod" #mandatory
version="1.0.0" #mandatory
displayName="Example Mod" #mandatory
#authors=""
description='''
Example mod description.
'''
[[dependencies.examplemod]] #optional
    modId="neoforge" #mandatory
    type="required" #mandatory
    versionRange="[21.1.0,)" #mandatory
    ordering="NONE"
    side="BOTH"
[[dependencies.examplemod]]
    modId="minecraft"
    type="required"
    versionRange="[1.21.1]"
    ordering="NONE"
    side="BOTH"
`;

/** https://docs.minecraftforge.net/en/1.12.x/gettingstarted/structuring/ */
export const mcmodExample = `    [{
      "modid": "examplemod",
      "name": "Example Mod",
      "description": "Lets you craft dirt into diamonds. This is a traditional mod that has existed for eons. It is ancient. The holy Notch created it. Jeb rainbowfied it. Dinnerbone made it upside down. Etc.",
      "version": "1.0.0.0",
      "mcversion": "1.10.2",
      "logoFile": "assets/examplemod/textures/logo.png",
      "url": "minecraftforge.net/",
      "updateJSON": "minecraftforge.net/versions.json",
      "authorList": ["Author"],
      "credits": "I'd like to thank my mother and father."
    }]`;

/** https://docs.papermc.io/paper/dev/plugin-yml */
export const pluginYmlExample = `name: Example-Plugin
version: 1.0.0
main: com.example.paperplugin.ExamplePlugin
description: An example plugin
author: PaperMC
website: https://papermc.io
api-version: '26.3'
libraries:
  - com.google.guava:guava:30.1.1-jre
  - com.google.code.gson:gson:2.8.6
permissions:
  permission.node:
    description: "This is a permission node"
    default: op
    children:
      permission.node.child: true
commands:
  command:
    description: "This is a command"
    usage: "/command <arg>"
    aliases: [cmd, command]
depend: [Vault, WorldEdit]
`;

/** https://docs.papermc.io/paper/dev/getting-started/paper-plugins, both examples */
export const paperPluginExample = `name: Example-Plugin
version: '1.0'
main: com.example.paperplugin.ExamplePlugin
description: A Paper plugin showcase
api-version: '26.3'
bootstrapper: com.example.paperplugin.ExamplePluginBootstrap
loader: com.example.paperplugin.ExamplePluginLoader
dependencies:
  bootstrap:
    # Let's say that RegistryPlugin registers some data that your plugin needs to use
    RegistryPlugin:
      load: BEFORE
      required: true
      join-classpath: true # Defaults to true
  server:
    # Add a required "RequiredPlugin" dependency, which will load AFTER your plugin.
    RequiredPlugin:
      load: AFTER
      required: true
      # This means that your plugin will not have access to their classpath
      join-classpath: false
`;

/**
 * written for this test, keys from BungeeCord's PluginDescription.java
 * https://github.com/SpigotMC/BungeeCord/blob/master/api/src/main/java/net/md_5/bungee/api/plugin/PluginDescription.java
 */
export const bungeeExample = `name: TestPlugin
main: me.username.testplugin.TestPlugin
version: 1.0
author: username
depends: [Other]
softDepends:
- Third
`;

/** https://docs.papermc.io/velocity/dev/velocity-plugin-json */
export const velocityExample = `{

  "id": "example-plugin",
  "main": "com.example.testplugin.TestPluginMain",
  "name": "Velocity Example Plugin",
  "version": "1.0.0",
  "description": "An example plugin for showcasing the plugin json file.",
  "url": "https://github.com/PaperMC/docs",
  "authors": ["Strokkur24"],
  "dependencies": [

    {
      "id": "luckperms",
      "optional": true
    }
  ],
  "provides": ["other-plugin"]
}`;
